import { AIUnavailableError, isLocalOnly, resolveMode, type CallMeta, type Route } from '../ai/hybrid';
import {
  disposal,
  foodRescue,
  repairDeep,
  repairQuick,
  triage,
  type Disposal,
  type FoodRescue,
  type Img,
  type RepairDeep,
  type RepairQuick,
  type Triage,
} from '../ai/tasks';
import { settings } from '../firebase';
import { addLedger, addShelf, estimateImpact, type Outcome } from '../store';
import { $, badge, el, esc, kg, list, prepareImage, toast, usd } from './dom';
import { attach, cameraOn, cameraSupported, capture, flipCamera, startCamera, stopCamera } from './camera';
import { renderEngine } from './engine';
import { centerOf, confetti } from './fx';

const SAMPLES = [
  { label: '🥬 Wilting spinach', note: 'wilting spinach, bought 6 days ago' },
  { label: '🍞 Stale bread', note: 'half a stale sourdough loaf' },
  { label: '🔌 Frayed charger', note: 'USB-C charging cable frayed near the plug' },
  { label: '🎒 Split zipper', note: 'backpack zipper keeps splitting open' },
  { label: '👖 Torn jeans', note: 'jeans with a torn knee' },
  { label: '🔋 Dead batteries', note: 'used AA batteries' },
];

interface ScanState {
  img?: Img & { url: string };
  note: string;
  busy: boolean;
}
const state: ScanState = { note: '', busy: false };

export function regionCode(): string {
  return localStorage.getItem('binit.region') || settings.defaultRegion;
}

export function renderScan(view: HTMLElement) {
  view.innerHTML = `
    <section class="hero">
      <div class="orbit" aria-hidden="true"><b>🗑️</b><span>🍌</span><span>🔌</span><span>👖</span><span>🥬</span><span>🔋</span><span>🎒</span></div>
      <div class="eyebrow">The last stop before the bin</div>
      <h1>Don't bin it.<br/><span class="grad">Rescue it.</span></h1>
      <p>Point your camera at anything you're about to throw away. AI on your device tells you how to eat it, fix it, or bin it right.</p>
      <div class="steps-strip"><span><b>01</b> snap</span><span><b>02</b> Nano thinks on-device</span><span><b>03</b> eat · fix · bin right</span></div>
    </section>

    <section class="card capture">
      ${viewfinder()}
      <input id="photo" type="file" accept="image/*" hidden />
      <label class="lbl" for="note">Anything we should know? <span class="muted small">(optional, or just describe it)</span></label>
      <textarea id="note" rows="2" placeholder="“bought 5 days ago”, “sparks near the plug”, “zip keeps splitting”">${esc(state.note)}</textarea>
      <div class="row wrap">
        <button id="go" class="btn primary go" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Checking…' : '⚡ Can this still be used?'}</button>
        ${state.img || state.note ? `<button id="clear" class="btn ghost">Start over</button>` : ''}
      </div>
      <div class="samples"><span class="muted">or try</span>
        ${SAMPLES.map((s, i) => `<button class="chip" data-sample="${i}">${s.label}</button>`).join('')}
      </div>
    </section>

    <div id="results" aria-live="polite"></div>
    <div id="engine-slot"></div>
    <p class="foot">Hybrid AI by Firebase AI Logic · Gemini Nano on-device, Gemini in the cloud · <a href="https://github.com/VinaySharma0718/before-you-bin-it" target="_blank" rel="noopener">source</a></p>
  `;

  void renderEngine($('#engine-slot', view));

  const video = view.querySelector<HTMLVideoElement>('video');
  if (video) attach(video);

  const photo = $<HTMLInputElement>('#photo', view);
  photo.addEventListener('change', async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    stopCamera();
    state.img = await prepareImage(f);
    renderScan(view);
  });
  view.querySelectorAll('[data-upload]').forEach((b) => b.addEventListener('click', () => photo.click()));
  $('[data-cam]', view)?.addEventListener('click', async () => {
    try {
      await startCamera();
      state.img = undefined;
      renderScan(view);
    } catch {
      toast('Camera blocked — upload a photo instead.');
      photo.click();
    }
  });
  $('[data-flip]', view)?.addEventListener('click', async () => {
    await flipCamera();
    renderScan(view);
  });
  $('[data-close]', view)?.addEventListener('click', () => {
    stopCamera();
    renderScan(view);
  });
  $('[data-shutter]', view)?.addEventListener('click', () => {
    if (!video) return;
    state.img = capture(video);
    stopCamera();
    renderScan(view);
    $('.viewfinder', view).append(el('<div class="flashframe"></div>'));
    void run(view);
  });
  $('[data-retake]', view)?.addEventListener('click', async () => {
    state.img = undefined;
    results(view).innerHTML = '';
    if (cameraSupported()) {
      try {
        await startCamera();
      } catch {
        /* fall through to empty state */
      }
    }
    renderScan(view);
  });
  $<HTMLTextAreaElement>('#note', view).addEventListener('input', (e) => (state.note = (e.target as HTMLTextAreaElement).value));
  $('#clear', view)?.addEventListener('click', () => {
    state.img = undefined;
    state.note = '';
    renderScan(view);
  });
  view.querySelectorAll<HTMLButtonElement>('[data-sample]').forEach((b) =>
    b.addEventListener('click', () => {
      stopCamera();
      state.img = undefined;
      state.note = SAMPLES[+b.dataset.sample!].note;
      renderScan(view);
      void run(view);
    }),
  );
  $('#go', view).addEventListener('click', () => {
    const v = view.querySelector<HTMLVideoElement>('video');
    if (v && cameraOn()) {
      state.img = capture(v);
      stopCamera();
      renderScan(view);
    }
    void run(view);
  });
}

function viewfinder(): string {
  const corners = `<span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
    <div class="laser"></div><div class="scan-label">ANALYZING</div>`;
  if (state.img)
    return `<div class="viewfinder frozen">${corners}<img src="${state.img.url}" alt="Your photo" />
      <button class="icon-btn retake" data-retake title="Retake" aria-label="Retake photo">↺</button></div>`;
  if (cameraOn())
    return `<div class="viewfinder live">${corners}<video playsinline muted autoplay></video>
      <div class="vf-controls">
        <button class="icon-btn" data-upload title="Upload" aria-label="Upload a photo">🖼️</button>
        <button class="shutter" data-shutter aria-label="Take photo and check"></button>
        <button class="icon-btn" data-flip title="Flip camera" aria-label="Flip camera">🔄</button>
      </div>
      <button class="icon-btn retake" data-close title="Close camera" aria-label="Close camera">✕</button></div>`;
  return `<div class="viewfinder">${corners}
    <div class="vf-empty">
      <div class="big">Point. Shoot. <span class="grad">Rescue.</span></div>
      <div class="muted small">Food going off? Something broken? Not sure which bin?</div>
      <div class="row wrap">
        ${cameraSupported() ? `<button class="btn primary" data-cam>📷 Open camera</button>` : ''}
        <button class="btn" data-upload>🖼️ Upload photo</button>
      </div>
    </div></div>`;
}

// ---------- the flow ----------

function results(view: HTMLElement) {
  return $('#results', view);
}

function loading(view: HTMLElement, text: string, route: Route = 'local-first') {
  const mode = resolveMode(route);
  const local = mode !== 'prefer_in_cloud';
  const c = el(`<section class="card loading">
    <div class="route ${local ? 'to-chip' : 'to-cloud'}">
      <span class="node chip ${local ? 'active' : ''}">🔒 Nano<small>on-device</small></span>
      <span class="wire"><i class="pkt"></i><span class="brain">🧠</span></span>
      <span class="node cloudn ${local ? '' : 'active'}">☁️ Gemini<small>cloud</small></span>
    </div>
    <p>${esc(text)} <span class="mono small">${local ? (mode === 'only_on_device' ? 'on-device only' : 'on-device first') : 'cloud first'}</span></p>
    <div class="skeleton"></div><div class="skeleton w60"></div>
  </section>`);
  results(view).append(c);
  c.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  return c;
}

function scanning(view: HTMLElement, on: boolean) {
  view.querySelector('.viewfinder')?.classList.toggle('scanning', on);
}

function fail(view: HTMLElement, card: HTMLElement, e: unknown) {
  console.error(e);
  const msg = e instanceof AIUnavailableError ? e.message : `Something went wrong: ${(e as Error).message ?? e}`;
  card.replaceWith(el(`<section class="card error"><b>Couldn't finish that.</b><p>${esc(msg)}</p></section>`));
  state.busy = false;
  scanning(view, false);
  const go = $<HTMLButtonElement>('#go', view);
  if (go) {
    go.disabled = false;
    go.textContent = '↻ Try again';
  }
}

async function run(view: HTMLElement) {
  if (!state.img && !state.note.trim()) {
    toast('Add a photo or describe the item first.');
    return;
  }
  state.busy = true;
  const go = $<HTMLButtonElement>('#go', view);
  go.disabled = true;
  go.textContent = 'Checking…';
  results(view).innerHTML = '';

  const img = state.img ? { mimeType: state.img.mimeType, base64: state.img.base64 } : undefined;
  const note = state.note.trim();

  scanning(view, true);
  let card = loading(view, 'Identifying it…');
  try {
    const { data: t, meta } = await triage(note, img);
    scanning(view, false);
    card.replaceWith(triageCard(t, meta, state.img?.url));

    if (t.category === 'food') {
      card = loading(view, 'Checking if it is still good to eat…');
      const r = await foodRescue(t, note, img);
      card.replaceWith(foodCard(view, t, r.data, r.meta));
      if (r.data.verdict === 'discard') await runDisposal(view, t);
    } else if (t.category === 'object') {
      card = loading(view, 'Diagnosing the problem…');
      const q = await repairQuick(t, note, img);
      card.replaceWith(repairCard(view, t, q.data, q.meta, note, img));
      const reason = escalationReason(q.data);
      if (reason && q.data.fixable) {
        if (isLocalOnly() || !navigator.onLine) {
          results(view).append(
            el(`<section class="card note">🔒 ${esc(reason)} A detailed cloud guide would help, but you're in on-device-only mode${
              navigator.onLine ? '' : ' (offline)'
            }.</section>`),
          );
        } else {
          await runDeep(view, t, q.data, note, img, reason);
        }
      } else if (!q.data.fixable) {
        await runDisposal(view, t);
      }
    } else {
      card.replaceWith(
        el(`<section class="card note">🤔 Not sure what that is. Add a short description in the box above and try again.</section>`),
      );
    }
  } catch (e) {
    fail(view, card, e);
    return;
  }
  state.busy = false;
  go.disabled = false;
  go.textContent = '⚡ Check again';
}

/** Hybrid routing decision: when does a repair question deserve the bigger cloud model? */
function escalationReason(q: RepairQuick): string | null {
  const threshold = settings.repairEscalationConfidence;
  if (q.confidence < threshold)
    return `Quick-check confidence ${Math.round(q.confidence * 100)}% is below the ${Math.round(threshold * 100)}% threshold.`;
  if (q.difficulty === 'hard') return 'The quick check rated this repair as hard.';
  return null;
}

async function runDeep(view: HTMLElement, t: Triage, q: RepairQuick, note: string, img: Img | undefined, reason: string) {
  results(view).append(el(`<section class="card note escalate">⬆️ <b>Escalating to cloud.</b> ${esc(reason)}</section>`));
  const card = loading(view, 'Writing a detailed repair guide…', 'cloud-first');
  try {
    const d = await repairDeep(t, q, note, img);
    card.replaceWith(deepCard(view, t, d.data, d.meta));
  } catch (e) {
    fail(view, card, e);
  }
}

async function runDisposal(view: HTMLElement, t: Triage) {
  const card = loading(view, 'Finding the right way to get rid of it…');
  try {
    const d = await disposal(t, regionCode());
    card.replaceWith(disposalCard(view, t, d.data, d.meta));
  } catch (e) {
    fail(view, card, e);
  }
}

// ---------- cards ----------

function triageCard(t: Triage, m: CallMeta, thumb?: string) {
  const [stamp, cls, glow] =
    t.category === 'food' ? ['Eat it', 'food', 'glow-food'] : t.category === 'object' ? ['Fix it', 'fix', 'glow-fix'] : ['Hmm?', 'bin', 'glow-bin'];
  return el(`<section class="card triage ${glow}">
    <span class="stamp ${cls}">${stamp}</span>
    <div class="card-head"><span class="kicker">Identified</span>${badge(m)}</div>
    ${thumb ? `<img class="thumb" src="${thumb}" alt="" />` : ''}
    <h2>${esc(t.item)}</h2>
    <p class="muted">${esc(t.condition)}</p>
    <div class="facts">
      <span>⚖️ ~${kg(t.estimatedWeightKg)}</span><span>🏷️ new ≈ ${usd(t.estimatedReplacementCostUsd)}</span>
      ${t.materials.slice(0, 3).map((x) => `<span>${esc(x)}</span>`).join('')}
    </div>
    <div class="conf" title="Model confidence ${Math.round(t.confidence * 100)}%"><i style="width:${Math.round(t.confidence * 100)}%"></i></div>
    <div class="small muted mono" style="margin-top:4px">confidence ${Math.round(t.confidence * 100)}%</div>
  </section>`);
}

const VERDICT: Record<FoodRescue['verdict'], [string, string]> = {
  use_now: ['Eat it today', 'good'],
  use_soon: ['Still good — use soon', 'good'],
  preserve: ['Preserve it', 'ok'],
  discard: ['Not safe to eat', 'bad'],
};

function foodCard(view: HTMLElement, t: Triage, r: FoodRescue, m: CallMeta) {
  const [label, tone] = VERDICT[r.verdict] ?? VERDICT.use_soon;
  const c = el(`<section class="card food glow-food">
    <div class="card-head"><span class="verdict ${tone}">${label}</span>${badge(m)}</div>
    <p class="muted">⚠️ ${esc(r.safetyNote)}</p>
    ${
      r.verdict !== 'discard' && r.recipe?.title
        ? `<h3>${esc(r.recipe.title)} <span class="muted">· ${r.recipe.minutes} min</span></h3>
           <div class="two"><div><h4>You need</h4>${list(r.recipe.ingredients)}</div><div><h4>Steps</h4>${list(r.recipe.steps, true)}</div></div>`
        : ''
    }
    <p class="tip">💡 ${esc(r.storageTip)}</p>
    ${
      r.verdict !== 'discard'
        ? `<div class="row wrap">
            <button class="btn primary" data-act="eat">I'll cook it now</button>
            ${r.useByDays > 0 ? `<button class="btn" data-act="shelf">Save to use-soon shelf (${Math.round(r.useByDays)} d)</button>` : ''}
            <button class="btn ghost" data-act="bin">It's past saving</button>
          </div>`
        : ''
    }
  </section>`);
  c.querySelector('[data-act="eat"]')?.addEventListener('click', () => {
    void log(t, 'eaten');
    done(c, 'Nice — logged as eaten. 🎉');
  });
  c.querySelector('[data-act="shelf"]')?.addEventListener('click', () => {
    void addShelf({ item: t.item, addedAt: Date.now(), useByDays: Math.max(1, Math.round(r.useByDays)), weightKg: t.estimatedWeightKg, valueUsd: t.estimatedReplacementCostUsd });
    done(c, 'Added to your use-soon shelf. We\'ll keep it at the top.');
  });
  c.querySelector('[data-act="bin"]')?.addEventListener('click', () => {
    done(c, '');
    void runDisposal(view, t);
  });
  return c;
}

function repairCard(view: HTMLElement, t: Triage, q: RepairQuick, m: CallMeta, note: string, img?: Img) {
  const c = el(`<section class="card repair glow-fix">
    <div class="card-head"><span class="verdict ${q.fixable ? (q.worthFixing ? 'good' : 'ok') : 'bad'}">${
      q.fixable ? (q.worthFixing ? `Fixable · ${q.difficulty}` : 'Fixable, but marginal') : 'Not repairable at home'
    }</span>${badge(m)}</div>
    <p><b>Diagnosis:</b> ${esc(q.diagnosis)}</p>
    ${q.safetyWarning ? `<p class="warnline">⚠️ ${esc(q.safetyWarning)}</p>` : ''}
    ${q.fixable && q.steps.length ? `<h4>Quick fix${q.timeMinutes ? ` · ~${q.timeMinutes} min` : ''}${q.fixCostUsd ? ` · ${usd(q.fixCostUsd)}` : ''}</h4>${list(q.steps, true)}` : ''}
    ${q.tools.length ? `<p class="muted">Tools: ${esc(q.tools.join(', '))}</p>` : ''}
    <p class="tip">⚖️ ${esc(q.reason)}</p>
    <div class="row wrap">
      ${q.fixable ? `<button class="btn primary" data-act="fixed">I fixed it!</button>` : ''}
      ${q.fixable ? `<button class="btn" data-act="deep">Detailed guide ☁️</button>` : ''}
      <button class="btn ghost" data-act="dispose">${q.fixable ? "Can't fix it" : 'How do I get rid of it?'}</button>
    </div>
  </section>`);
  c.querySelector('[data-act="fixed"]')?.addEventListener('click', () => {
    void log(t, 'repaired', q.fixCostUsd);
    done(c, 'Repaired! That one stays out of the bin. 🛠️');
  });
  c.querySelector('[data-act="deep"]')?.addEventListener('click', (e) => {
    (e.currentTarget as HTMLButtonElement).disabled = true;
    void runDeep(view, t, q, note, img, 'You asked for more detail.');
  });
  c.querySelector('[data-act="dispose"]')?.addEventListener('click', () => {
    done(c, '');
    void runDisposal(view, t);
  });
  return c;
}

function deepCard(view: HTMLElement, t: Triage, d: RepairDeep, m: CallMeta) {
  const c = el(`<section class="card deep glow-cloud">
    <div class="card-head"><span class="kicker">Detailed repair guide</span>${badge(m)}</div>
    <p><b>Diagnosis:</b> ${esc(d.diagnosis)}</p>
    ${d.safetyWarnings.length ? `<div class="warnbox">⚠️ ${list(d.safetyWarnings)}</div>` : ''}
    <div class="two">
      <div><h4>Tools</h4>${list(d.tools)}</div>
      <div><h4>Parts</h4>${list(d.parts.map((p) => `${p.name} (~${usd(p.approxCostUsd)})`))}</div>
    </div>
    <h4>Steps · ~${d.timeMinutes} min · ${usd(d.fixCostUsd)}</h4>
    <ol class="steps">${d.steps.map((s) => `<li><b>${esc(s.title)}</b><br/>${esc(s.detail)}</li>`).join('')}</ol>
    <p class="tip">⚖️ ${esc(d.reason)}</p>
    <p class="muted">If it fails: ${esc(d.ifItFails)}</p>
    <div class="row wrap">
      <button class="btn primary" data-act="fixed">I fixed it!</button>
      <button class="btn ghost" data-act="dispose">Can't fix it</button>
    </div>
  </section>`);
  c.querySelector('[data-act="fixed"]')!.addEventListener('click', () => {
    void log(t, 'repaired', d.fixCostUsd);
    done(c, 'Repaired! That one stays out of the bin. 🛠️');
  });
  c.querySelector('[data-act="dispose"]')!.addEventListener('click', () => {
    done(c, '');
    void runDisposal(view, t);
  });
  return c;
}

const STREAM: Record<Disposal['stream'], { label: string; icon: string; outcome: Outcome }> = {
  donate: { label: 'Donate it', icon: '🤝', outcome: 'donated' },
  resell: { label: 'Resell it', icon: '🏷️', outcome: 'resold' },
  recycle: { label: 'Recycle', icon: '♻️', outcome: 'recycled' },
  compost: { label: 'Compost', icon: '🌱', outcome: 'composted' },
  ewaste: { label: 'E-waste drop-off', icon: '🔌', outcome: 'ewaste' },
  hazardous: { label: 'Hazardous drop-off', icon: '☣️', outcome: 'ewaste' },
  landfill: { label: 'General waste (last resort)', icon: '🗑️', outcome: 'landfill' },
};

function disposalCard(view: HTMLElement, t: Triage, d: Disposal, m: CallMeta) {
  const s = STREAM[d.stream] ?? STREAM.landfill;
  const regions = Object.keys(settings.disposalRules);
  const c = el(`<section class="card dispose glow-bin">
    <div class="card-head"><span class="verdict ${d.stream === 'landfill' ? 'bad' : 'ok'}">${s.icon} ${s.label}</span>${badge(m)}</div>
    <p>${esc(d.why)}</p>
    <div class="two"><div><h4>Prep</h4>${list(d.prep)}</div><div><h4>Where</h4>${list(d.instructions)}</div></div>
    <div class="row wrap">
      <button class="btn primary" data-act="done">Done — I did that</button>
      <label class="muted small">Rules for
        <select data-act="region">${regions.map((r) => `<option ${r === regionCode() ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>
      </label>
    </div>
  </section>`);
  c.querySelector('[data-act="done"]')!.addEventListener('click', () => {
    void log(t, s.outcome);
    done(c, d.stream === 'landfill' ? 'Logged. Thanks for checking first.' : 'Logged — binned right! ♻️');
  });
  c.querySelector<HTMLSelectElement>('[data-act="region"]')!.addEventListener('change', (e) => {
    localStorage.setItem('binit.region', (e.target as HTMLSelectElement).value);
    c.remove();
    void runDisposal(view, t);
  });
  return c;
}

async function log(t: Triage, outcome: Outcome, fixCostUsd = 0) {
  const imp = estimateImpact(t.category, outcome, t.estimatedWeightKg, t.estimatedReplacementCostUsd, fixCostUsd);
  await addLedger({ createdAt: Date.now(), item: t.item, category: t.category, outcome, ...imp });
  if (outcome !== 'landfill') confetti(lastClick);
  if (imp.co2Kg > 0) toast(`+${kg(imp.weightKg)} kept out of the bin · ${imp.co2Kg.toFixed(1)} kg CO₂e avoided`);
}

let lastClick: { x: number; y: number } | undefined;
document.addEventListener('pointerdown', (e) => (lastClick = { x: e.clientX, y: e.clientY }), true);

function done(card: HTMLElement, msg: string) {
  lastClick ??= centerOf(card);
  card.querySelectorAll('button, select').forEach((b) => ((b as HTMLButtonElement).disabled = true));
  if (msg) card.append(el(`<p class="done">✅ ${esc(msg)}</p>`));
}

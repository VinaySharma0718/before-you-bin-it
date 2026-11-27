import { AIUnavailableError, isLocalOnly, type CallMeta } from '../ai/hybrid';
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
import { renderEngine } from './engine';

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
      <h1>Before you bin it…</h1>
      <p>Snap anything you're about to throw away. We'll help you <b>eat it</b>, <b>fix it</b>, or <b>bin it right</b>.</p>
    </section>

    <section class="card capture">
      <label class="shot ${state.img ? 'has-img' : ''}" for="photo">
        ${state.img ? `<img src="${state.img.url}" alt="Your photo" />` : `<span class="shot-ico">📷</span><span>Take or choose a photo</span>`}
      </label>
      <input id="photo" type="file" accept="image/*" capture="environment" hidden />
      <label class="lbl" for="note">Anything we should know? <span class="muted">(optional, or describe it instead of a photo)</span></label>
      <textarea id="note" rows="2" placeholder="e.g. “bought 5 days ago”, “sparks near the plug”">${esc(state.note)}</textarea>
      <div class="row">
        <button id="go" class="btn primary" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Checking…' : 'Can this still be used?'}</button>
        ${state.img || state.note ? `<button id="clear" class="btn ghost">Clear</button>` : ''}
      </div>
      <div class="samples"><span class="muted">Try one:</span>
        ${SAMPLES.map((s, i) => `<button class="chip" data-sample="${i}">${s.label}</button>`).join('')}
      </div>
    </section>

    <div id="results" aria-live="polite"></div>
    <div id="engine-slot"></div>
  `;

  renderEngine($('#engine-slot', view));

  $<HTMLInputElement>('#photo', view).addEventListener('change', async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    state.img = await prepareImage(f);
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
      state.img = undefined;
      state.note = SAMPLES[+b.dataset.sample!].note;
      renderScan(view);
      void run(view);
    }),
  );
  $('#go', view).addEventListener('click', () => void run(view));
}

// ---------- the flow ----------

function results(view: HTMLElement) {
  return $('#results', view);
}

function loading(view: HTMLElement, text: string) {
  const c = el(`<section class="card loading"><div class="spinner"></div><p>${esc(text)}</p></section>`);
  results(view).append(c);
  c.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  return c;
}

function fail(view: HTMLElement, card: HTMLElement, e: unknown) {
  console.error(e);
  const msg = e instanceof AIUnavailableError ? e.message : `Something went wrong: ${(e as Error).message ?? e}`;
  card.replaceWith(el(`<section class="card error"><b>Couldn't finish that.</b><p>${esc(msg)}</p></section>`));
  state.busy = false;
  const go = $<HTMLButtonElement>('#go', view);
  if (go) {
    go.disabled = false;
    go.textContent = 'Try again';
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

  let card = loading(view, 'Looking at it…');
  try {
    const { data: t, meta } = await triage(note, img);
    card.replaceWith(triageCard(t, meta));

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
  go.textContent = 'Check again';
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
  const card = loading(view, 'Writing a detailed repair guide…');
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

function triageCard(t: Triage, m: CallMeta) {
  const icon = t.category === 'food' ? '🍽️' : t.category === 'object' ? '🔧' : '❓';
  return el(`<section class="card triage">
    <div class="card-head"><span class="kicker">Identified</span>${badge(m)}</div>
    <h2>${icon} ${esc(t.item)}</h2>
    <p>${esc(t.condition)}</p>
    <div class="facts">
      <span>~${kg(t.estimatedWeightKg)}</span><span>new ≈ ${usd(t.estimatedReplacementCostUsd)}</span>
      <span>confidence ${Math.round(t.confidence * 100)}%</span>
    </div>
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
  const c = el(`<section class="card food">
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
  const c = el(`<section class="card repair">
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
  const c = el(`<section class="card deep">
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
  const c = el(`<section class="card dispose">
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
  if (imp.co2Kg > 0) toast(`+${kg(imp.weightKg)} kept out of the bin · ${imp.co2Kg.toFixed(1)} kg CO₂e avoided`);
}

function done(card: HTMLElement, msg: string) {
  card.querySelectorAll('button, select').forEach((b) => ((b as HTMLButtonElement).disabled = true));
  if (msg) card.append(el(`<p class="done">✅ ${esc(msg)}</p>`));
}

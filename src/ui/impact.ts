import { callLog } from '../ai/hybrid';
import { settings } from '../firebase';
import { listLedger, type LedgerEntry, type Outcome } from '../store';
import { esc, fmtMs } from './dom';
import { countUp } from './fx';

const OUTCOME_LABEL: Record<Outcome, string> = {
  eaten: '🍽️ Eaten',
  repaired: '🔧 Repaired',
  donated: '🤝 Donated',
  resold: '🏷️ Resold',
  recycled: '♻️ Recycled',
  composted: '🌱 Composted',
  ewaste: '🔌 E-waste',
  landfill: '🗑️ Landfill',
};

/** Levels by kg kept out of the bin. */
const LEVELS = [
  { kg: 0, name: 'Seedling', e: '🌱' },
  { kg: 1, name: 'Sprout', e: '🌿' },
  { kg: 5, name: 'Fixer', e: '🔧' },
  { kg: 15, name: 'Waste Warrior', e: '🛡️' },
  { kg: 50, name: 'Circular Legend', e: '🌍' },
];

// Equivalence factors (approximate, US EPA greenhouse gas equivalencies & WRAP):
const KG_CO2_PER_KM_CAR = 0.25; // ≈ 400 g CO2 per mile, average passenger car
const KG_CO2_PER_PHONE_CHARGE = 0.0082;
const KG_FOOD_PER_MEAL = 0.42;

function achievements(entries: LedgerEntry[], onDevicePct: number) {
  const n = (o: Outcome) => entries.filter((e) => e.outcome === o).length;
  return [
    { e: '🥇', name: 'First rescue', got: entries.some((e) => e.outcome !== 'landfill') },
    { e: '🍳', name: 'Fridge hero · 3 eaten', got: n('eaten') >= 3 },
    { e: '🛠️', name: 'Fixer · first repair', got: n('repaired') >= 1 },
    { e: '♻️', name: 'Right bin', got: n('recycled') + n('composted') + n('ewaste') >= 1 },
    { e: '🤝', name: 'Second life · donated', got: n('donated') + n('resold') >= 1 },
    { e: '🔒', name: 'Private by default · 80% on-device', got: onDevicePct >= 80 && callLog().length >= 5 },
  ];
}

export async function renderImpact(view: HTMLElement) {
  view.innerHTML = `<section class="hero"><div class="eyebrow">Your scoreboard</div><h1>Impact<span class="grad">.</span></h1>
    <p>Every item you checked before binning, and where the AI ran.</p></section><div id="imp"></div>`;
  const entries = await listLedger();
  const kept = entries.filter((e) => e.outcome !== 'landfill');
  const totalKg = kept.reduce((s, e) => s + e.weightKg, 0);
  const co2 = entries.reduce((s, e) => s + e.co2Kg, 0);
  const money = entries.reduce((s, e) => s + e.moneySavedUsd, 0);
  const rescued = entries.filter((e) => e.outcome === 'eaten' || e.outcome === 'repaired').length;
  const diversion = entries.length ? Math.round((kept.length / entries.length) * 100) : 0;
  const foodKg = entries.filter((e) => e.outcome === 'eaten').reduce((s, e) => s + e.weightKg, 0);

  const lvlIdx = LEVELS.reduce((idx, l, i) => (totalKg >= l.kg ? i : idx), 0);
  const lvl = LEVELS[lvlIdx];
  const next = LEVELS[lvlIdx + 1];
  const pct = next ? Math.min(100, ((totalKg - lvl.kg) / (next.kg - lvl.kg)) * 100) : 100;

  const byOutcome = new Map<Outcome, number>();
  entries.forEach((e) => byOutcome.set(e.outcome, (byOutcome.get(e.outcome) ?? 0) + 1));
  const maxCount = Math.max(1, ...byOutcome.values());

  const calls = callLog();
  const on = calls.filter((c) => c.source === 'on_device');
  const cloud = calls.filter((c) => c.source === 'in_cloud');
  const avg = (a: typeof calls) => (a.length ? Math.round(a.reduce((s, c) => s + c.ms, 0) / a.length) : 0);
  const onPct = calls.length ? Math.round((on.length / calls.length) * 100) : 0;

  const R = 52;
  const C = 2 * Math.PI * R;

  const box = view.querySelector<HTMLElement>('#imp')!;
  box.innerHTML = `
    <section class="card level">
      <div class="emblem">${lvl.e}</div>
      <div>
        <div class="kicker">Level ${lvlIdx + 1}</div>
        <h2>${lvl.name}</h2>
        <div class="xp"><i style="width:${pct}%"></i></div>
        <div class="small muted mono" style="margin-top:6px">${
          next ? `${(next.kg - totalKg).toFixed(1)} kg to ${next.e} ${next.name}` : 'Max level. Legendary.'
        }</div>
      </div>
    </section>

    <section class="stats">
      <div class="stat"><b data-count="${totalKg}" data-fmt="kg">0</b><span>kept out of the bin</span></div>
      <div class="stat"><b data-count="${co2}" data-fmt="kg1">0</b><span>CO₂e avoided (est.)</span></div>
      <div class="stat"><b data-count="${money}" data-fmt="usd">0</b><span>money saved</span></div>
      <div class="stat"><b data-count="${rescued}" data-fmt="int">0</b><span>eaten or fixed</span></div>
    </section>

    <section class="card">
      <div class="card-head"><h3>That's like…</h3><span class="kicker">approx.</span></div>
      <div class="equiv">
        <div><span class="e">🚗</span><b data-count="${co2 / KG_CO2_PER_KM_CAR}" data-fmt="int">0</b><span>km not driven</span></div>
        <div><span class="e">📱</span><b data-count="${co2 / KG_CO2_PER_PHONE_CHARGE}" data-fmt="int">0</b><span>phone charges</span></div>
        <div><span class="e">🍲</span><b data-count="${foodKg / KG_FOOD_PER_MEAL}" data-fmt="int">0</b><span>meals not wasted</span></div>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h3>What happened to things</h3></div>
      ${
        entries.length
          ? `<div class="ringwrap">
              <svg class="ring" viewBox="0 0 130 130" role="img" aria-label="${diversion}% diverted from landfill">
                <defs><linearGradient id="ringgrad" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#3ef2c4"/><stop offset="1" stop-color="#b6ff5c"/></linearGradient></defs>
                <circle class="bg" cx="65" cy="65" r="${R}"/>
                <circle class="fg" cx="65" cy="65" r="${R}" transform="rotate(-90 65 65)" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-target="${C * (1 - diversion / 100)}"/>
                <text x="65" y="68" text-anchor="middle">${diversion}%</text>
                <text class="sub" x="65" y="86" text-anchor="middle">DIVERTED</text>
              </svg>
              <ul class="bars">${[...byOutcome.entries()]
                .sort((a, b) => b[1] - a[1])
                .map(
                  ([o, n]) =>
                    `<li><span>${OUTCOME_LABEL[o]}</span><div class="bar ${o === 'landfill' ? 'bad' : ''}"><i style="width:${(n / maxCount) * 100}%"></i></div><b class="mono">${n}</b></li>`,
                )
                .join('')}</ul>
            </div>`
          : `<div class="empty"><span class="em">🫙</span><p class="muted">Nothing logged yet. Go rescue something!</p></div>`
      }
    </section>

    <section class="card">
      <div class="card-head"><h3>Where the AI ran</h3><span class="pill good">${onPct}% on-device</span></div>
      <div class="split" title="green = on-device, blue = cloud"><i style="width:${onPct}%"></i></div>
      <ul class="kv">
        <li><span>🔒 On-device (Gemini Nano)</span><b>${on.length} calls · avg ${fmtMs(avg(on))}</b></li>
        <li><span>☁️ Cloud (Gemini)</span><b>${cloud.length} calls · avg ${fmtMs(avg(cloud))}</b></li>
        <li><span>↪ Automatic fallbacks</span><b>${calls.filter((c) => c.fallback).length}</b></li>
      </ul>
      ${
        calls.length
          ? `<details style="margin-top:8px"><summary class="muted small">Recent calls</summary><ul class="log">${calls
              .slice(0, 15)
              .map(
                (c) =>
                  `<li><span>${c.source === 'on_device' ? '🔒' : '☁️'} ${esc(c.task)}</span><span class="muted mono small">${esc(c.mode)}${c.demo ? ' · demo' : ''}</span><b>${fmtMs(c.ms)}</b></li>`,
              )
              .join('')}</ul></details>`
          : ''
      }
    </section>

    <section class="card">
      <div class="card-head"><h3>Achievements</h3></div>
      <div class="badges">${achievements(entries, onPct)
        .map((a) => `<div class="ach ${a.got ? '' : 'locked'}"><span class="e">${a.e}</span>${esc(a.name)}</div>`)
        .join('')}</div>
    </section>

    <section class="card">
      <h3>Recent</h3>
      ${
        entries.length
          ? `<ul class="recent">${entries
              .slice(0, 12)
              .map(
                (e) =>
                  `<li><span>${OUTCOME_LABEL[e.outcome]}</span><span class="grow">${esc(e.item)}</span><span class="muted mono small">${new Date(e.createdAt).toLocaleDateString()}</span></li>`,
              )
              .join('')}</ul>`
          : `<p class="muted">Nothing yet.</p>`
      }
    </section>

    <details class="card method">
      <summary>How we estimate impact</summary>
      <p>Weights and replacement prices are the model's estimate for each item. CO₂e avoided = weight × a factor:
      food eaten instead of wasted ${settings.co2PerKg.food} kg/kg, products repaired/donated instead of replaced ${settings.co2PerKg.object} kg/kg,
      recycling/composting instead of landfill ${settings.co2PerKg.diverted} kg/kg. Factors are conservative averages from food-waste (WRAP/FAO) and product-lifecycle literature,
      tunable in Firebase Remote Config. Equivalents use US EPA averages (≈0.25 kg CO₂ per car-km, ≈8 g per phone charge) and 420 g per meal (WRAP). Estimates, not audits.</p>
    </details>`;

  const fmts: Record<string, (n: number) => string> = {
    kg: (n) => (n >= 10 ? `${n.toFixed(0)} kg` : `${n.toFixed(2)} kg`),
    kg1: (n) => `${n.toFixed(1)} kg`,
    usd: (n) => `$${n.toFixed(n >= 100 ? 0 : 2)}`,
    int: (n) => `${Math.round(n)}`,
  };
  box.querySelectorAll<HTMLElement>('[data-count]').forEach((el) => countUp(el, Number(el.dataset.count), fmts[el.dataset.fmt!]));
  setTimeout(
    () => box.querySelectorAll<SVGCircleElement>('.ring .fg').forEach((c) => c.setAttribute('stroke-dashoffset', c.dataset.target!)),
    80,
  );
}

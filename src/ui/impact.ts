import { callLog } from '../ai/hybrid';
import { settings } from '../firebase';
import { listLedger, type Outcome } from '../store';
import { esc, fmtMs, kg, usd } from './dom';

const OUTCOME_LABEL: Record<Outcome, string> = {
  eaten: '🍽️ Eaten',
  repaired: '🔧 Repaired',
  donated: '🤝 Donated',
  resold: '🏷️ Resold',
  recycled: '♻️ Recycled',
  composted: '🌱 Composted',
  ewaste: '🔌 E-waste / hazardous',
  landfill: '🗑️ Landfill',
};

export async function renderImpact(view: HTMLElement) {
  view.innerHTML = `<section class="hero"><h1>Your impact</h1><p>Every item you checked before binning.</p></section><div id="imp"></div>`;
  const entries = await listLedger();
  const kept = entries.filter((e) => e.outcome !== 'landfill');
  const totalKg = kept.reduce((s, e) => s + e.weightKg, 0);
  const co2 = entries.reduce((s, e) => s + e.co2Kg, 0);
  const money = entries.reduce((s, e) => s + e.moneySavedUsd, 0);
  const rescued = entries.filter((e) => e.outcome === 'eaten' || e.outcome === 'repaired').length;
  const diversion = entries.length ? Math.round((kept.length / entries.length) * 100) : 0;

  const byOutcome = new Map<Outcome, number>();
  entries.forEach((e) => byOutcome.set(e.outcome, (byOutcome.get(e.outcome) ?? 0) + 1));
  const maxCount = Math.max(1, ...byOutcome.values());

  const calls = callLog();
  const on = calls.filter((c) => c.source === 'on_device');
  const cloud = calls.filter((c) => c.source === 'in_cloud');
  const avg = (a: typeof calls) => (a.length ? Math.round(a.reduce((s, c) => s + c.ms, 0) / a.length) : 0);
  const onPct = calls.length ? Math.round((on.length / calls.length) * 100) : 0;

  view.querySelector('#imp')!.innerHTML = `
    <section class="stats">
      <div class="stat"><b>${kg(totalKg)}</b><span>kept out of the bin</span></div>
      <div class="stat"><b>${co2.toFixed(1)} kg</b><span>CO₂e avoided (est.)</span></div>
      <div class="stat"><b>${usd(money)}</b><span>saved</span></div>
      <div class="stat"><b>${rescued}</b><span>items eaten or fixed</span></div>
    </section>

    <section class="card">
      <div class="card-head"><h3>What happened to things</h3><span class="pill good">${diversion}% diverted from landfill</span></div>
      ${
        entries.length
          ? `<ul class="bars">${[...byOutcome.entries()]
              .sort((a, b) => b[1] - a[1])
              .map(
                ([o, n]) =>
                  `<li><span>${OUTCOME_LABEL[o]}</span><div class="bar ${o === 'landfill' ? 'bad' : ''}"><i style="width:${(n / maxCount) * 100}%"></i></div><b>${n}</b></li>`,
              )
              .join('')}</ul>`
          : `<p class="muted">No decisions logged yet — scan something!</p>`
      }
    </section>

    <section class="card">
      <div class="card-head"><h3>Where the AI ran</h3><span class="pill good">${onPct}% on-device</span></div>
      <div class="split"><i style="width:${onPct}%"></i></div>
      <ul class="kv">
        <li><span>🔒 On-device calls</span><b>${on.length} · avg ${fmtMs(avg(on))}</b></li>
        <li><span>☁️ Cloud calls</span><b>${cloud.length} · avg ${fmtMs(avg(cloud))}</b></li>
        <li><span>Fallbacks</span><b>${calls.filter((c) => c.fallback).length}</b></li>
      </ul>
      ${
        calls.length
          ? `<details><summary class="muted small">Recent calls</summary><ul class="log">${calls
              .slice(0, 15)
              .map(
                (c) =>
                  `<li><span>${c.source === 'on_device' ? '🔒' : '☁️'} ${esc(c.task)}</span><span class="muted">${esc(c.mode)}${c.demo ? ' · demo' : ''}</span><b>${fmtMs(c.ms)}</b></li>`,
              )
              .join('')}</ul></details>`
          : ''
      }
    </section>

    <section class="card">
      <h3>Recent</h3>
      ${
        entries.length
          ? `<ul class="recent">${entries
              .slice(0, 12)
              .map(
                (e) =>
                  `<li><span>${OUTCOME_LABEL[e.outcome]}</span><span class="grow">${esc(e.item)}</span><span class="muted">${new Date(e.createdAt).toLocaleDateString()}</span></li>`,
              )
              .join('')}</ul>`
          : `<p class="muted">Nothing yet.</p>`
      }
    </section>

    <details class="card method">
      <summary>How we estimate impact</summary>
      <p>Weights and replacement prices are the model's estimate for each item. CO₂e avoided = weight × a factor:
      food eaten instead of wasted ${settings.co2PerKg.food} kg/kg, products repaired/donated instead of replaced ${settings.co2PerKg.object} kg/kg,
      recycling/composting instead of landfill ${settings.co2PerKg.diverted} kg/kg. Factors are conservative averages from food-waste (WRAP/FAO) and product-lifecycle literature
      and are tunable in Firebase Remote Config. Treat them as estimates, not audits.</p>
    </details>`;
}

import { AIUnavailableError } from '../ai/hybrid';
import { mealPlan } from '../ai/tasks';
import { addLedger, addShelf, daysLeft, estimateImpact, listShelf, removeShelf, type ShelfItem } from '../store';
import { $, badge, el, esc, kg, toast } from './dom';
import { confetti } from './fx';

export async function renderShelf(view: HTMLElement) {
  view.innerHTML = `<section class="hero"><div class="eyebrow">Eat me first</div><h1>Use-soon <span class="grad">shelf</span></h1><p>Food you saved from the bin, most urgent first. Eat these before you buy more.</p></section>
    <div id="shelf"><section class="card loading"><div class="spinner"></div></section></div>`;
  const items = await listShelf();
  const box = $('#shelf', view);

  box.innerHTML = `
    <section class="card">
      ${
        items.length
          ? `<ul class="shelf">${items.map(row).join('')}</ul>`
          : `<div class="empty"><span class="em">🥫</span><p class="muted">Nothing here yet. Scan food that's still good and tap <b>Save to use-soon shelf</b>, or add something below.</p></div>`
      }
      <form id="add" class="row wrap add">
        <input name="item" placeholder="Add an item, e.g. half a cabbage" required />
        <input name="days" type="number" min="1" max="30" value="3" aria-label="Days until it spoils" />
        <button class="btn">Add</button>
      </form>
    </section>
    ${
      items.length >= 2
        ? `<button id="plan" class="btn primary wide">✨ Plan meals that use all of these · cloud</button>`
        : ''
    }
    <div id="plan-out"></div>`;

  box.querySelectorAll<HTMLButtonElement>('[data-used]').forEach((b) =>
    b.addEventListener('click', async () => {
      const it = items.find((i) => i.id === b.dataset.used)!;
      const imp = estimateImpact('food', 'eaten', it.weightKg, it.valueUsd);
      await addLedger({ createdAt: Date.now(), item: it.item, category: 'food', outcome: 'eaten', ...imp });
      await removeShelf(it.id!);
      confetti({ x: b.getBoundingClientRect().left + 30, y: b.getBoundingClientRect().top });
      toast(`+${kg(imp.weightKg)} of food rescued 🎉`);
      void renderShelf(view);
    }),
  );
  box.querySelectorAll<HTMLButtonElement>('[data-binned]').forEach((b) =>
    b.addEventListener('click', async () => {
      const it = items.find((i) => i.id === b.dataset.binned)!;
      await addLedger({ createdAt: Date.now(), item: it.item, category: 'food', outcome: 'landfill', weightKg: it.weightKg, co2Kg: 0, moneySavedUsd: 0 });
      await removeShelf(it.id!);
      void renderShelf(view);
    }),
  );
  $<HTMLFormElement>('#add', box).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement);
    await addShelf({
      item: String(f.get('item')).trim(),
      addedAt: Date.now(),
      useByDays: Number(f.get('days')) || 3,
      weightKg: 0.3,
      valueUsd: 3,
    });
    void renderShelf(view);
  });
  $('#plan', box)?.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    const out = $('#plan-out', box);
    out.innerHTML = `<section class="card loading"><div class="spinner"></div><p>Planning meals around what's expiring…</p></section>`;
    try {
      const { data, meta } = await mealPlan(items.map((i) => ({ item: i.item, daysLeft: Math.max(0, daysLeft(i)) })));
      out.innerHTML = '';
      out.append(
        el(`<section class="card plan glow-cloud">
          <div class="card-head"><span class="kicker">Your plan</span>${badge(meta)}</div>
          ${data.days
            .map(
              (d) => `<div class="day"><span class="dayn">${esc(d.day)}</span><div><b>${esc(d.meal)}</b>
              <div class="muted small">uses ${esc(d.uses.join(', '))}</div><p>${esc(d.quickSteps)}</p></div></div>`,
            )
            .join('')}
          ${data.tips.length ? `<p class="tip">💡 ${data.tips.map(esc).join('<br/>💡 ')}</p>` : ''}
        </section>`),
      );
    } catch (err) {
      out.innerHTML = `<section class="card error"><b>Couldn't plan meals.</b><p>${esc(
        err instanceof AIUnavailableError ? err.message : (err as Error).message,
      )}</p></section>`;
      b.disabled = false;
    }
  });
}

function row(i: ShelfItem) {
  const d = daysLeft(i);
  const color = d <= 0 ? '#ff6b5b' : d <= 1 ? '#ffd84d' : '#b6ff5c';
  const when = d < 0 ? `${-d} d overdue` : d === 0 ? 'eat today' : `${d} d left`;
  const frac = Math.max(0, Math.min(1, d / Math.max(1, i.useByDays)));
  const C = 2 * Math.PI * 16;
  const ring = `<svg class="fresh" viewBox="0 0 40 40" aria-hidden="true"><circle class="bg" cx="20" cy="20" r="16"/>
    <circle cx="20" cy="20" r="16" stroke="${color}" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - frac)}" transform="rotate(-90 20 20)"/>
    <text x="20" y="24" text-anchor="middle">${Math.max(0, d)}</text></svg>`;
  return `<li>${ring}<span class="grow">${esc(i.item)}<small style="color:${color}">${when}</small></span>
    <button class="btn small" data-used="${esc(i.id)}">Used it</button>
    <button class="btn small ghost" data-binned="${esc(i.id)}" title="It went off">Binned</button></li>`;
}

import { AIUnavailableError } from '../ai/hybrid';
import { mealPlan } from '../ai/tasks';
import { addLedger, addShelf, daysLeft, estimateImpact, listShelf, removeShelf, type ShelfItem } from '../store';
import { $, badge, el, esc, kg, toast } from './dom';

export async function renderShelf(view: HTMLElement) {
  view.innerHTML = `<section class="hero"><h1>Use-soon shelf</h1><p>Food you've saved, most urgent first. Eat these before you buy more.</p></section>
    <div id="shelf"><section class="card loading"><div class="spinner"></div></section></div>`;
  const items = await listShelf();
  const box = $('#shelf', view);

  box.innerHTML = `
    <section class="card">
      ${
        items.length
          ? `<ul class="shelf">${items.map(row).join('')}</ul>`
          : `<p class="muted">Nothing here yet. When you scan food that's still good, tap <b>Save to use-soon shelf</b>.</p>`
      }
      <form id="add" class="row wrap add">
        <input name="item" placeholder="Add an item, e.g. half a cabbage" required />
        <input name="days" type="number" min="1" max="30" value="3" aria-label="Days until it spoils" />
        <button class="btn">Add</button>
      </form>
    </section>
    ${
      items.length >= 2
        ? `<button id="plan" class="btn primary wide">Plan meals to use all of these ☁️</button>`
        : ''
    }
    <div id="plan-out"></div>`;

  box.querySelectorAll<HTMLButtonElement>('[data-used]').forEach((b) =>
    b.addEventListener('click', async () => {
      const it = items.find((i) => i.id === b.dataset.used)!;
      const imp = estimateImpact('food', 'eaten', it.weightKg, it.valueUsd);
      await addLedger({ createdAt: Date.now(), item: it.item, category: 'food', outcome: 'eaten', ...imp });
      await removeShelf(it.id!);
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
        el(`<section class="card plan">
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
  const tone = d <= 0 ? 'bad' : d <= 1 ? 'ok' : 'good';
  const when = d < 0 ? `${-d} d overdue` : d === 0 ? 'today' : `${d} d left`;
  return `<li><span class="pill ${tone}">${when}</span><span class="grow">${esc(i.item)}</span>
    <button class="btn small" data-used="${esc(i.id)}">Used it</button>
    <button class="btn small ghost" data-binned="${esc(i.id)}" title="It went off">Binned</button></li>`;
}

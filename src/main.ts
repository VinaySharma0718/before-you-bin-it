import './styles.css';
import { onCall } from './ai/hybrid';
import { DEMO_MODE } from './config';
import { initFirebase } from './firebase';
import { setReport } from './ui/engine';
import { renderImpact } from './ui/impact';
import { renderScan } from './ui/scan';
import { renderShelf } from './ui/shelf';

type Tab = 'scan' | 'shelf' | 'impact';

const root = document.getElementById('app')!;
root.innerHTML = `
  <header class="top">
    <div class="brand"><img src="/icon.svg" alt="" width="28" height="28"/><span>Before You Bin It</span></div>
    <span id="net" class="pill"></span>
  </header>
  ${DEMO_MODE ? `<div class="demo-banner">Demo mode — no Firebase config found, so AI answers are canned examples. See README to connect Firebase AI Logic.</div>` : ''}
  <main id="view"><section class="card loading"><div class="spinner"></div><p>Starting up…</p></section></main>
  <nav class="tabs">
    <button data-tab="scan">📷<span>Check</span></button>
    <button data-tab="shelf">🥫<span>Shelf</span></button>
    <button data-tab="impact">📊<span>Impact</span></button>
  </nav>`;

const view = document.getElementById('view')!;
let tab: Tab = (location.hash.slice(1) as Tab) || 'scan';

function show(t: Tab) {
  tab = ['scan', 'shelf', 'impact'].includes(t) ? t : 'scan';
  history.replaceState(null, '', `#${tab}`);
  root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  if (tab === 'scan') renderScan(view);
  else if (tab === 'shelf') void renderShelf(view);
  else void renderImpact(view);
  window.scrollTo({ top: 0 });
}

root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab as Tab)));

function updateNet() {
  const n = document.getElementById('net')!;
  n.textContent = navigator.onLine ? '● Online' : '● Offline';
  n.className = `pill ${navigator.onLine ? 'good' : 'ok'}`;
}
window.addEventListener('hashchange', () => {
  const t = location.hash.slice(1) as Tab;
  if (t !== tab) show(t);
});
window.addEventListener('online', updateNet);
window.addEventListener('offline', updateNet);
document.addEventListener('binit:mode', () => tab === 'scan' && renderScan(view));
onCall(() => tab === 'impact' && void renderImpact(view));
updateNet();

initFirebase()
  .then(setReport)
  .catch((e) => console.error('[BinIt] Firebase init failed', e))
  .finally(() => show(tab));

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

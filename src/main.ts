import './styles.css';
import { callLog, onCall, type CallMeta } from './ai/hybrid';
import { DEMO_MODE } from './config';
import { initFirebase } from './firebase';
import { stopCamera } from './ui/camera';
import { setReport } from './ui/engine';
import { renderImpact } from './ui/impact';
import { renderScan } from './ui/scan';
import { renderShelf } from './ui/shelf';

type Tab = 'scan' | 'shelf' | 'impact';

const root = document.getElementById('app')!;
document.body.insertAdjacentHTML('afterbegin', '<div class="aurora" aria-hidden="true"><i></i><i></i><i></i></div>');
root.innerHTML = `
  <header class="top">
    <div class="brand"><img src="/icon.svg" alt="" width="30" height="30"/><div>Before You Bin It<small>hybrid ai · eat · fix · bin right</small></div></div>
    <div class="meter" title="AI calls so far: on-device vs cloud">
      <span id="net" class="net-dot"></span>
      <span class="side on" id="m-on">🔒 <b>0</b></span>
      <span class="wire"><i id="m-bar" style="width:50%"></i></span>
      <span class="side cloud" id="m-cloud"><b>0</b> ☁️</span>
    </div>
  </header>
  ${DEMO_MODE ? `<div class="demo-banner">⚠ Demo mode: no Firebase config found, so AI answers are canned examples. See README to connect Firebase AI Logic.</div>` : ''}
  <main id="view"><section class="card loading"><div class="skeleton"></div><div class="skeleton w60"></div></section></main>
  <nav class="tabs" aria-label="Sections">
    <button data-tab="scan">📷<span>Check</span></button>
    <button data-tab="shelf">🥫<span>Shelf</span></button>
    <button data-tab="impact">📊<span>Impact</span></button>
  </nav>`;

const view = document.getElementById('view')!;
let tab: Tab = (location.hash.slice(1) as Tab) || 'scan';

function show(t: Tab) {
  tab = ['scan', 'shelf', 'impact'].includes(t) ? t : 'scan';
  if (tab !== 'scan') stopCamera();
  history.replaceState(null, '', `#${tab}`);
  root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  if (tab === 'scan') renderScan(view);
  else if (tab === 'shelf') void renderShelf(view);
  else void renderImpact(view);
  window.scrollTo({ top: 0 });
}

root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab as Tab)));
window.addEventListener('hashchange', () => {
  const t = location.hash.slice(1) as Tab;
  if (t !== tab) show(t);
});

// ---- header route meter: live count of on-device vs cloud calls ----
function updateMeter(flash?: CallMeta) {
  const calls = callLog();
  const on = calls.filter((c) => c.source === 'on_device').length;
  const cl = calls.length - on;
  const elOn = document.getElementById('m-on')!;
  const elCl = document.getElementById('m-cloud')!;
  elOn.querySelector('b')!.textContent = String(on);
  elCl.querySelector('b')!.textContent = String(cl);
  (document.getElementById('m-bar') as HTMLElement).style.width = `${calls.length ? (on / calls.length) * 100 : 50}%`;
  if (flash) {
    const target = flash.source === 'on_device' ? elOn : elCl;
    target.classList.remove('flash');
    void target.offsetWidth;
    target.classList.add('flash');
  }
}
onCall((m) => {
  updateMeter(m);
  if (tab === 'impact') void renderImpact(view);
});
updateMeter();

function updateNet() {
  const n = document.getElementById('net')!;
  n.classList.toggle('off', !navigator.onLine);
  n.title = navigator.onLine ? 'Online' : 'Offline: on-device only';
}
window.addEventListener('online', updateNet);
window.addEventListener('offline', updateNet);
document.addEventListener('binit:mode', () => tab === 'scan' && renderScan(view));
updateNet();

initFirebase()
  .then(setReport)
  .catch((e) => console.error('[BinIt] Firebase init failed', e))
  .finally(() => show(tab));

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

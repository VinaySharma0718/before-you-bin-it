/** "Engine room" panel: shows where AI will run and lets the user force on-device only. */
import { downloadOnDeviceModel, isLocalOnly, onDeviceAvailability, setLocalOnly } from '../ai/hybrid';
import type { InitReport } from '../firebase';
import { settings } from '../firebase';
import { esc } from './dom';

let report: InitReport | null = null;
export function setReport(r: InitReport) {
  report = r;
}

const LABEL: Record<string, [string, string]> = {
  available: ['Ready', 'good'],
  downloadable: ['Not downloaded yet', 'ok'],
  downloading: ['Downloading…', 'ok'],
  unavailable: ['Not supported on this device', 'bad'],
  unsupported: ['Not available in this browser', 'bad'],
};

export async function renderEngine(slot: HTMLElement) {
  const avail = await onDeviceAvailability();
  const [label, tone] = LABEL[avail];
  const r = report;
  slot.innerHTML = `
  <details class="card engine" ${sessionStorage.getItem('binit.engineOpen') ? 'open' : ''}>
    <summary>⚙️ Where does the AI run? <span class="pill ${tone}">On-device: ${label}</span></summary>
    <div class="engine-body">
      <p>Quick checks (identify, food safety, simple fixes, disposal) run <b>on this device</b> with Gemini Nano when it's available — private, instant, and they work offline.
      Heavy jobs (detailed repair guides, multi-day meal plans) go to <b>Gemini in the cloud</b>. If Nano isn't available, everything falls back to the cloud automatically.</p>
      ${
        avail === 'downloadable'
          ? `<button class="btn" id="dl">Download on-device model</button> <span id="dlp" class="muted"></span>`
          : ''
      }
      ${
        avail === 'unsupported'
          ? `<p class="muted small">For on-device AI, use desktop Chrome with the built-in Prompt API (Gemini Nano). Everything still works via the cloud.</p>`
          : ''
      }
      <label class="switch"><input type="checkbox" id="localonly" ${isLocalOnly() ? 'checked' : ''}/> <span>🔒 Private mode: never send anything to the cloud</span></label>
      <ul class="kv">
        <li><span>Network</span><b>${navigator.onLine ? 'Online' : 'Offline — on-device only'}</b></li>
        <li><span>Firebase</span><b>${r?.demo ? 'Demo mode (no config)' : 'Connected'}</b></li>
        ${
          r && !r.demo
            ? `<li><span>App Check</span><b>${esc(r.appCheck)}</b></li>
               <li><span>Auth</span><b>${esc(r.auth)}</b></li>
               <li><span>Remote Config</span><b>${esc(r.remoteConfig)}</b></li>`
            : ''
        }
        <li><span>Cloud model</span><b>${esc(settings.cloudModel)}</b></li>
        <li><span>Escalate repairs below</span><b>${Math.round(settings.repairEscalationConfidence * 100)}% confidence</b></li>
      </ul>
    </div>
  </details>`;

  const det = slot.querySelector('details')!;
  det.addEventListener('toggle', () =>
    det.open ? sessionStorage.setItem('binit.engineOpen', '1') : sessionStorage.removeItem('binit.engineOpen'),
  );
  slot.querySelector<HTMLInputElement>('#localonly')!.addEventListener('change', (e) => {
    setLocalOnly((e.target as HTMLInputElement).checked);
    document.dispatchEvent(new CustomEvent('binit:mode'));
  });
  slot.querySelector('#dl')?.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    const p = slot.querySelector('#dlp')!;
    try {
      await downloadOnDeviceModel((pct) => (p.textContent = `${pct}%`));
      void renderEngine(slot);
    } catch (err) {
      p.textContent = `Download failed: ${(err as Error).message}`;
      b.disabled = false;
    }
  });
}

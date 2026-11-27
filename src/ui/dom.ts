import type { CallMeta } from '../ai/hybrid';

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector(sel) as T;

export function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function el(html: string): HTMLElement {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
}

export function fmtMs(ms: number) {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function badge(m: CallMeta): string {
  const on = m.source === 'on_device';
  const title = on
    ? 'Ran on this device with Gemini Nano. Nothing left your browser.'
    : 'Ran in the cloud with Gemini via Firebase AI Logic.';
  return `<span class="badge ${on ? 'on' : 'cloud'}" title="${esc(title)}">${on ? '🔒 On-device' : '☁️ Cloud'} · ${fmtMs(m.ms)}${
    m.demo ? ' · DEMO' : ''
  }</span>${m.fallback ? `<span class="badge warn" title="Automatic fallback">${esc(m.fallback)}</span>` : ''}`;
}

export function list(items: string[], ordered = false) {
  if (!items?.length) return '';
  const tag = ordered ? 'ol' : 'ul';
  return `<${tag}>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</${tag}>`;
}

export function toast(msg: string) {
  const t = el(`<div class="toast" role="status">${esc(msg)}</div>`);
  document.body.append(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.remove(), 300);
  }, 3200);
}

export function usd(n: number) {
  return `$${(Math.round(n * 100) / 100).toFixed(n >= 100 ? 0 : 2)}`;
}

export function kg(n: number) {
  return n >= 10 ? `${n.toFixed(0)} kg` : `${n.toFixed(2)} kg`;
}

/** Downscale a photo to ≤768px JPEG and return base64 (keeps on-device prompts fast and cloud payloads small). */
export async function prepareImage(file: File): Promise<{ mimeType: string; base64: string; url: string }> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 768 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.82);
  return { mimeType: 'image/jpeg', base64: url.split(',')[1], url };
}

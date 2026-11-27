/** Live camera viewfinder (getUserMedia). The stream survives re-renders; call attach() on each new <video>. */

let stream: MediaStream | null = null;
let facing: 'environment' | 'user' = 'environment';

export const cameraSupported = () => !!navigator.mediaDevices?.getUserMedia;
export const cameraOn = () => !!stream;

export async function startCamera(): Promise<void> {
  stopCamera();
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 960 } },
    audio: false,
  });
}

export async function flipCamera(): Promise<void> {
  facing = facing === 'environment' ? 'user' : 'environment';
  await startCamera();
}

export function stopCamera() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

export function attach(video: HTMLVideoElement) {
  if (!stream) return;
  video.srcObject = stream;
  video.classList.toggle('mirror', facing === 'user');
  void video.play().catch(() => {});
}

/** Grab the current frame, downscaled to ≤768px JPEG. */
export function capture(video: HTMLVideoElement): { mimeType: string; base64: string; url: string } {
  const w = video.videoWidth || 768;
  const h = video.videoHeight || 576;
  const scale = Math.min(1, 768 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const ctx = c.getContext('2d')!;
  if (facing === 'user') {
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.82);
  return { mimeType: 'image/jpeg', base64: url.split(',')[1], url };
}

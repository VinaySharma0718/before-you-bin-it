/**
 * Hybrid inference layer built on Firebase AI Logic.
 *
 * Every AI call in the app goes through `runJson`, which:
 *   1. picks an InferenceMode from the task's route + the user's privacy setting + connectivity,
 *   2. asks Firebase AI Logic for a hybrid GenerativeModel (Gemini Nano in Chrome on-device, Gemini in the cloud),
 *   3. constrains output to a JSON schema on both sides (responseConstraint on-device, responseJsonSchema in cloud),
 *   4. records where it actually ran (`response.inferenceSource`) and how long it took.
 */
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  InferenceSource,
  type AI,
  type Part,
} from 'firebase/ai';
import { DEMO_MODE } from '../config';
import { app, settings } from '../firebase';
import { mockRun } from './mock';

export type Source = 'on_device' | 'in_cloud';

/** How a task would like to run. The final mode can be stricter (privacy / offline). */
export type Route = 'local-first' | 'cloud-first';

export interface CallMeta {
  task: string;
  source: Source;
  mode: InferenceMode;
  ms: number;
  demo: boolean;
  fallback?: string;
  at: number;
}

export interface AIResult<T> {
  data: T;
  meta: CallMeta;
}

export interface RunOptions {
  task: string;
  prompt: string;
  image?: { mimeType: string; base64: string };
  schema: Record<string, unknown>;
  route: Route;
  /** Use the stronger cloud model (detailed guides, multi-day plans). */
  deep?: boolean;
}

// ---------- user preferences & connectivity ----------

const PRIVACY_KEY = 'binit.localOnly';
export function isLocalOnly(): boolean {
  return localStorage.getItem(PRIVACY_KEY) === '1';
}
export function setLocalOnly(v: boolean) {
  localStorage.setItem(PRIVACY_KEY, v ? '1' : '0');
}

export function resolveMode(route: Route): InferenceMode {
  if (isLocalOnly() || !navigator.onLine) return InferenceMode.ONLY_ON_DEVICE;
  return route === 'local-first' ? InferenceMode.PREFER_ON_DEVICE : InferenceMode.PREFER_IN_CLOUD;
}

// ---------- on-device model status (Chrome Prompt API) ----------

type Availability = 'available' | 'downloadable' | 'downloading' | 'unavailable' | 'unsupported';

interface ChromeLanguageModel {
  availability(opts?: object): Promise<Exclude<Availability, 'unsupported'>>;
  create(opts?: object): Promise<{ destroy(): void }>;
}

const ON_DEVICE_IO = {
  expectedInputs: [{ type: 'text', languages: ['en'] }, { type: 'image' }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

function chromeLM(): ChromeLanguageModel | undefined {
  return (globalThis as unknown as { LanguageModel?: ChromeLanguageModel }).LanguageModel;
}

export async function onDeviceAvailability(): Promise<Availability> {
  const lm = chromeLM();
  if (!lm) return 'unsupported';
  try {
    return await lm.availability(ON_DEVICE_IO);
  } catch {
    return 'unavailable';
  }
}

/** Triggers the Gemini Nano download (must be called from a user gesture). */
export async function downloadOnDeviceModel(onProgress: (pct: number) => void): Promise<void> {
  const lm = chromeLM();
  if (!lm) throw new Error('This browser has no on-device model API.');
  const session = await lm.create({
    ...ON_DEVICE_IO,
    monitor(m: EventTarget) {
      m.addEventListener('downloadprogress', (e) => onProgress(Math.round(((e as unknown as { loaded: number }).loaded ?? 0) * 100)));
    },
  });
  session.destroy();
}

// ---------- call log (powers the "where did it run" stats) ----------

const LOG_KEY = 'binit.calls';
const listeners = new Set<(m: CallMeta) => void>();

export function onCall(fn: (m: CallMeta) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function callLog(): CallMeta[] {
  try {
    return JSON.parse(localStorage.getItem(LOG_KEY) || '[]') as CallMeta[];
  } catch {
    return [];
  }
}
function record(m: CallMeta) {
  const log = [m, ...callLog()].slice(0, 200);
  localStorage.setItem(LOG_KEY, JSON.stringify(log));
  listeners.forEach((fn) => fn(m));
}

// ---------- the core call ----------

let ai: AI | null = null;
function getAi(): AI {
  if (!app) throw new Error('Firebase is not initialised');
  ai ??= getAI(app, { backend: new GoogleAIBackend() });
  return ai;
}

export class AIUnavailableError extends Error {}

export async function runJson<T>(opts: RunOptions): Promise<AIResult<T>> {
  const mode = resolveMode(opts.route);
  const t0 = performance.now();

  if (DEMO_MODE) {
    const data = await mockRun<T>(opts);
    // Mirror the real SDK's routing: local-first only stays local if Nano is actually available.
    const nano = (await onDeviceAvailability()) === 'available';
    const local = mode === InferenceMode.ONLY_ON_DEVICE || (mode === InferenceMode.PREFER_ON_DEVICE && nano);
    const meta: CallMeta = {
      task: opts.task,
      source: local ? 'on_device' : 'in_cloud',
      mode,
      ms: Math.round(performance.now() - t0),
      demo: true,
      at: Date.now(),
    };
    record(meta);
    return { data, meta };
  }

  try {
    return await callOnce<T>(opts, mode, t0);
  } catch (err) {
    // PREFER_ON_DEVICE only falls back when the local model is *unavailable*. If Nano is present but
    // fails on this particular input (e.g. an image it can't handle), retry in the cloud ourselves.
    if (mode === InferenceMode.PREFER_ON_DEVICE && navigator.onLine && !isLocalOnly()) {
      console.warn(`[BinIt] ${opts.task}: on-device attempt failed, retrying in cloud`, err);
      return callOnce<T>(opts, InferenceMode.ONLY_IN_CLOUD, t0, 'on-device error → cloud');
    }
    if (mode === InferenceMode.ONLY_ON_DEVICE) {
      throw new AIUnavailableError(
        isLocalOnly()
          ? 'On-device only mode is on, but the on-device model is not ready in this browser. Turn the privacy switch off or download the model.'
          : "You're offline and the on-device model isn't available in this browser.",
      );
    }
    throw err;
  }
}

async function callOnce<T>(opts: RunOptions, mode: InferenceMode, t0: number, fallback?: string): Promise<AIResult<T>> {
  const model = getGenerativeModel(getAi(), {
    mode,
    onDeviceParams: {
      createOptions: ON_DEVICE_IO as never,
      promptOptions: { responseConstraint: opts.schema },
    },
    inCloudParams: {
      model: opts.deep ? settings.cloudDeepModel : settings.cloudModel,
      generationConfig: {
        responseMimeType: 'application/json',
        responseJsonSchema: opts.schema,
        temperature: 0.3,
      },
    },
  });

  const parts: Part[] = [{ type: 'text', text: opts.prompt }];
  if (opts.image) parts.push({ type: 'inlineData', inlineData: { mimeType: opts.image.mimeType, data: opts.image.base64 } });

  const result = await model.generateContent(parts);
  const res = result.response;
  const data = parseJson<T>(res.text());
  const source: Source = res.inferenceSource === InferenceSource.ON_DEVICE ? 'on_device' : 'in_cloud';
  const meta: CallMeta = {
    task: opts.task,
    source,
    mode,
    ms: Math.round(performance.now() - t0),
    demo: false,
    fallback,
    at: Date.now(),
  };
  record(meta);
  return { data, meta };
}

function parseJson<T>(text: string): T {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]) as T;
    throw new Error('The model returned something that was not JSON.');
  }
}

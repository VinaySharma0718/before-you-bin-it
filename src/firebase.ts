import { initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { fetchAndActivate, getRemoteConfig, getValue } from 'firebase/remote-config';
import {
  APPCHECK_DEBUG,
  APPCHECK_DEBUG_TOKEN,
  DEFAULT_SETTINGS,
  DEMO_MODE,
  RECAPTCHA_SITE_KEY,
  firebaseConfig,
  type Settings,
} from './config';

export let app: FirebaseApp | null = null;
export let db: Firestore | null = null;
export let uid: string | null = null;
export let settings: Settings = structuredClone(DEFAULT_SETTINGS);

export interface InitReport {
  demo: boolean;
  appCheck: 'recaptcha-enterprise' | 'debug-token' | 'off';
  auth: 'anonymous' | 'offline' | 'off';
  remoteConfig: 'fetched' | 'defaults';
}

export async function initFirebase(): Promise<InitReport> {
  if (DEMO_MODE) return { demo: true, appCheck: 'off', auth: 'off', remoteConfig: 'defaults' };

  app = initializeApp(firebaseConfig as Record<string, string>);

  // App Check is required by Firebase AI Logic. Debug tokens are accepted for judging.
  let appCheck: InitReport['appCheck'] = 'off';
  // Debug tokens only on localhost — never let a public deployment bypass reCAPTCHA.
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (APPCHECK_DEBUG && isLocal) {
    (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN =
      APPCHECK_DEBUG_TOKEN ?? true;
    appCheck = 'debug-token';
  }
  if (RECAPTCHA_SITE_KEY || appCheck === 'debug-token') {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY || 'debug-mode'),
      isTokenAutoRefreshEnabled: true,
    });
    if (appCheck !== 'debug-token') appCheck = 'recaptcha-enterprise';
  } else {
    console.warn('[BinIt] App Check not configured — Firebase AI Logic calls will be rejected if enforcement is on.');
  }

  // Firestore with offline persistence: the impact ledger works with no signal and syncs later.
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });

  // Anonymous auth: no sign-up friction, but each person's ledger is private to their uid.
  let auth: InitReport['auth'] = 'offline';
  try {
    const a = getAuth(app);
    await a.authStateReady();
    if (!a.currentUser) await signInAnonymously(a);
    uid = a.currentUser?.uid ?? null;
    if (uid) auth = 'anonymous';
  } catch (e) {
    console.warn('[BinIt] auth unavailable (offline?)', e);
  }

  // Remote Config: routing thresholds, model names, CO2 factors and local disposal rules.
  let remoteConfig: InitReport['remoteConfig'] = 'defaults';
  try {
    const rc = getRemoteConfig(app);
    rc.settings.minimumFetchIntervalMillis = import.meta.env.DEV ? 60_000 : 3_600_000;
    rc.defaultConfig = {
      repair_escalation_confidence: DEFAULT_SETTINGS.repairEscalationConfidence,
      cloud_model: DEFAULT_SETTINGS.cloudModel,
      cloud_deep_model: DEFAULT_SETTINGS.cloudDeepModel,
      co2_per_kg_json: JSON.stringify(DEFAULT_SETTINGS.co2PerKg),
      disposal_rules_json: JSON.stringify(DEFAULT_SETTINGS.disposalRules),
      default_region: DEFAULT_SETTINGS.defaultRegion,
    };
    await Promise.race([fetchAndActivate(rc), new Promise((r) => setTimeout(r, 4000))]);
    settings = {
      repairEscalationConfidence: getValue(rc, 'repair_escalation_confidence').asNumber(),
      cloudModel: getValue(rc, 'cloud_model').asString(),
      cloudDeepModel: getValue(rc, 'cloud_deep_model').asString(),
      co2PerKg: safeJson(getValue(rc, 'co2_per_kg_json').asString(), DEFAULT_SETTINGS.co2PerKg),
      disposalRules: {
        ...DEFAULT_SETTINGS.disposalRules,
        ...safeJson(getValue(rc, 'disposal_rules_json').asString(), {}),
      },
      defaultRegion: getValue(rc, 'default_region').asString() || 'generic',
    };
    if (getValue(rc, 'cloud_model').getSource() === 'remote') remoteConfig = 'fetched';
  } catch (e) {
    console.warn('[BinIt] remote config unavailable, using defaults', e);
  }

  return { demo: false, appCheck, auth, remoteConfig };
}

function safeJson<T>(s: string, fallback: T): T {
  try {
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
}

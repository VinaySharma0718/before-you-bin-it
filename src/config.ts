const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};

/** Demo mode: no Firebase config present. AI answers are canned, storage is local. */
export const DEMO_MODE = !firebaseConfig.apiKey || env.VITE_DEMO_MODE === 'true';

export const RECAPTCHA_SITE_KEY = env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY as string | undefined;
export const APPCHECK_DEBUG = env.VITE_APPCHECK_DEBUG === 'true';
export const APPCHECK_DEBUG_TOKEN = (env.VITE_APPCHECK_DEBUG_TOKEN as string | undefined) || undefined;

export type Category = 'food' | 'object' | 'unknown';

/** Values tunable at runtime from Firebase Remote Config. These are the in-app defaults. */
export interface Settings {
  /** Below this on-device confidence, repair questions escalate to the cloud model. */
  repairEscalationConfidence: number;
  /** Cloud model for quick tasks when on-device is unavailable. */
  cloudModel: string;
  /** Cloud model for hard tasks (detailed repair guides, meal plans). */
  cloudDeepModel: string;
  /** kg CO2e avoided per kg of item kept out of the bin (production + disposal). */
  co2PerKg: { food: number; object: number; unknown: number; diverted: number };
  /** Local disposal rules, by region code. Fed to the model so advice matches local bins. */
  disposalRules: Record<string, string>;
  defaultRegion: string;
}

export const DEFAULT_SETTINGS: Settings = {
  repairEscalationConfidence: 0.65,
  cloudModel: 'gemini-3.5-flash-lite',
  cloudDeepModel: 'gemini-3.5-flash-lite',
  // Rough, conservative published averages. Food: ~2.5 kg CO2e per kg wasted food (WRAP/FAO range 2–4).
  // Manufactured goods: ~10 kg CO2e per kg for mixed consumer products (electronics are far higher).
  // "diverted": recycling/composting instead of landfill — small credit.
  co2PerKg: { food: 2.5, object: 10, unknown: 3, diverted: 0.3 },
  disposalRules: {
    generic:
      'Typical municipal rules: clean dry paper/cardboard, rigid plastic bottles/tubs, metal cans and glass jars go in mixed recycling. ' +
      'Soft plastics/films usually do NOT go in curbside recycling. Food scraps go to compost/green bin if available. ' +
      'Batteries, electronics, cables, light bulbs and paint are hazardous/e-waste: take to a drop-off point, never the household bin. ' +
      'Usable clothing, shoes and household goods can be donated.',
    IN:
      'India (SWM Rules 2016): segregate at source into wet (green bin: food, peels), dry (blue bin: paper, plastic, metal, glass — clean), ' +
      'and domestic hazardous (sanitary waste wrapped separately; batteries, bulbs, e-waste to authorised e-waste collectors / kabadiwala-linked recyclers). ' +
      'Usable items can be given to local donation drives or sold to the kabadiwala.',
    US:
      'United States (varies by city): curbside single-stream takes clean paper, cardboard, plastic #1/#2 bottles and jugs, cans, glass. ' +
      'No plastic bags or film curbside (store drop-off). Batteries and electronics to retailer or county e-waste drop-off. Food scraps to compost if the city offers it.',
    UK:
      'United Kingdom: check the council; most take paper, card, cans, plastic bottles/pots/tubs/trays, glass. Food caddy for food waste. ' +
      'Batteries to supermarket collection points; WEEE electricals to Household Waste Recycling Centres or retailer take-back.',
  },
  defaultRegion: 'generic',
};

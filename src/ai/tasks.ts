/**
 * The app's AI tasks. Each one declares a route:
 *   local-first  → quick, private, works offline (Gemini Nano in Chrome; cloud only if Nano is missing)
 *   cloud-first  → heavy reasoning / long context (cloud Gemini; Nano if offline)
 * Repair is the interesting one: the on-device model answers first, and the app *escalates* to the cloud
 * only when Nano's own confidence is below a Remote Config threshold or the job is rated hard.
 */
import { settings } from '../firebase';
import type { Category } from '../config';
import { runJson, type AIResult } from './hybrid';

export interface Img {
  mimeType: string;
  base64: string;
}

// ---------- shared schema helpers ----------

const str = { type: 'string' };
const num = { type: 'number' };
const bool = { type: 'boolean' };
const strArr = { type: 'array', items: str };
const obj = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
});

// ---------- 1. Triage: what is this, and which flow? (local-first) ----------

export interface Triage {
  category: Category;
  item: string;
  condition: string;
  confidence: number;
  estimatedWeightKg: number;
  estimatedReplacementCostUsd: number;
  materials: string[];
}

const triageSchema = obj({
  category: { type: 'string', enum: ['food', 'object', 'unknown'] },
  item: str,
  condition: str,
  confidence: num,
  estimatedWeightKg: num,
  estimatedReplacementCostUsd: num,
  materials: strArr,
});

export function triage(note: string, image?: Img): Promise<AIResult<Triage>> {
  return runJson<Triage>({
    task: 'triage',
    route: 'local-first',
    schema: triageSchema,
    image,
    prompt: `You help people avoid throwing things away. Identify the ONE main item the person is about to bin${
      image ? ' in the photo' : ''
    }.
Person's note: "${note || '(none)'}"
Return JSON:
- category: "food" (anything edible: produce, leftovers, bread, dairy, packaged food) or "object" (anything else that could be repaired, reused or recycled) or "unknown".
- item: short name, e.g. "wilting spinach", "frayed USB-C cable".
- condition: one sentence describing visible problems/damage/spoilage.
- confidence: 0 to 1, how sure you are about the item and its condition.
- estimatedWeightKg: realistic weight of this item in kg.
- estimatedReplacementCostUsd: typical cost to buy a new one, in USD.
- materials: main materials (e.g. ["copper","PVC"], ["leafy greens"]).`,
  });
}

// ---------- 2a. Food rescue (local-first) ----------

export interface FoodRescue {
  verdict: 'use_now' | 'use_soon' | 'preserve' | 'discard';
  safetyNote: string;
  useByDays: number;
  recipe: { title: string; minutes: number; ingredients: string[]; steps: string[] };
  storageTip: string;
}

const foodSchema = obj({
  verdict: { type: 'string', enum: ['use_now', 'use_soon', 'preserve', 'discard'] },
  safetyNote: str,
  useByDays: num,
  recipe: obj({ title: str, minutes: num, ingredients: strArr, steps: strArr }),
  storageTip: str,
});

export function foodRescue(t: Triage, note: string, image?: Img): Promise<AIResult<FoodRescue>> {
  return runJson<FoodRescue>({
    task: 'food-rescue',
    route: 'local-first',
    schema: foodSchema,
    image,
    prompt: `Food item: ${t.item}. Condition: ${t.condition}. Person's note: "${note || '(none)'}".
Help them eat it instead of binning it. Be food-safe and conservative: visible mould on soft foods, bread, dairy,
leftovers or cooked rice older than 4 days, slimy/sour-smelling meat or fish, or bulging cans => verdict "discard".
Wilting greens, soft fruit, stale bread, overripe bananas are usually fine to use now.
Return JSON:
- verdict: "use_now" | "use_soon" | "preserve" (freeze/pickle/dry) | "discard".
- safetyNote: one sentence on what to check before eating.
- useByDays: days it will stay usable if stored well (0 if discard).
- recipe: a simple recipe that uses this item as the hero, with common pantry ingredients; max 6 steps. If discard, give an empty recipe with title "".
- storageTip: one practical tip to make it last longer.`,
  });
}

/** Multi-day plan over everything on the use-soon shelf (cloud-first: long context, planning). */
export interface MealPlan {
  days: { day: string; meal: string; uses: string[]; quickSteps: string }[];
  tips: string[];
}

export function mealPlan(items: { item: string; daysLeft: number }[]): Promise<AIResult<MealPlan>> {
  return runJson<MealPlan>({
    task: 'meal-plan',
    route: 'cloud-first',
    deep: true,
    schema: obj({
      days: { type: 'array', items: obj({ day: str, meal: str, uses: strArr, quickSteps: str }) },
      tips: strArr,
    }),
    prompt: `Make a realistic home meal plan for the next ${Math.min(5, Math.max(2, items.length))} days that uses up these
items before they spoil, most urgent first. Combine items into the same meal where it makes sense.
Items (days left): ${items.map((i) => `${i.item} (${i.daysLeft}d)`).join('; ')}.
Return JSON: days[] (day like "Day 1", meal name, uses = which listed items it uses, quickSteps = 1-2 sentences), tips[] (max 3 tips to waste less).`,
  });
}

// ---------- 2b. Repair: quick on-device diagnosis, cloud escalation ----------

export interface RepairQuick {
  fixable: boolean;
  difficulty: 'easy' | 'medium' | 'hard';
  confidence: number;
  diagnosis: string;
  tools: string[];
  steps: string[];
  timeMinutes: number;
  fixCostUsd: number;
  worthFixing: boolean;
  reason: string;
  safetyWarning: string;
}

const SAFETY = `Safety rules: never tell people to open mains-powered appliances, microwaves, CRTs, or swollen/damaged lithium batteries —
for those, say to stop using it and take it to a repair shop or e-waste point, set fixable=false or difficulty="hard".
Unplug before any electrical work.`;

export function repairQuick(t: Triage, note: string, image?: Img): Promise<AIResult<RepairQuick>> {
  return runJson<RepairQuick>({
    task: 'repair-quick',
    route: 'local-first',
    image,
    schema: obj({
      fixable: bool,
      difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
      confidence: num,
      diagnosis: str,
      tools: strArr,
      steps: strArr,
      timeMinutes: num,
      fixCostUsd: num,
      worthFixing: bool,
      reason: str,
      safetyWarning: str,
    }),
    prompt: `Item: ${t.item}. Condition: ${t.condition}. Person's note: "${note || '(none)'}".
A new one costs about $${t.estimatedReplacementCostUsd}. Diagnose the likely fault and give a quick home fix.
${SAFETY}
Return JSON:
- fixable, difficulty ("easy" = no special tools, under 20 min).
- confidence: 0-1, how sure you are of the diagnosis AND the fix. Be honest; say low if unsure.
- diagnosis: one sentence.
- tools: list (empty if none). steps: max 5 short steps.
- timeMinutes, fixCostUsd (parts/materials).
- worthFixing: compare fix cost and effort to replacement cost and the waste avoided. reason: one sentence.
- safetyWarning: one sentence, or "" if none.`,
  });
}

export interface RepairDeep {
  diagnosis: string;
  safetyWarnings: string[];
  tools: string[];
  parts: { name: string; approxCostUsd: number }[];
  steps: { title: string; detail: string }[];
  timeMinutes: number;
  fixCostUsd: number;
  worthFixing: boolean;
  reason: string;
  ifItFails: string;
}

export function repairDeep(t: Triage, quick: RepairQuick, note: string, image?: Img): Promise<AIResult<RepairDeep>> {
  return runJson<RepairDeep>({
    task: 'repair-deep',
    route: 'cloud-first',
    deep: true,
    image,
    schema: obj({
      diagnosis: str,
      safetyWarnings: strArr,
      tools: strArr,
      parts: { type: 'array', items: obj({ name: str, approxCostUsd: num }) },
      steps: { type: 'array', items: obj({ title: str, detail: str }) },
      timeMinutes: num,
      fixCostUsd: num,
      worthFixing: bool,
      reason: str,
      ifItFails: str,
    }),
    prompt: `You are an experienced repair-café volunteer. Item: ${t.item} (materials: ${t.materials.join(', ')}).
Condition: ${t.condition}. Person's note: "${note || '(none)'}". Replacement cost ≈ $${t.estimatedReplacementCostUsd}.
A quick on-device check said: "${quick.diagnosis}" (difficulty ${quick.difficulty}, confidence ${quick.confidence}).
Verify or correct that diagnosis and write a detailed, step-by-step repair guide a careful beginner can follow.
${SAFETY}
Return JSON: diagnosis, safetyWarnings[], tools[], parts[] with approximate USD cost, steps[] (title + detail, max 8),
timeMinutes, fixCostUsd, worthFixing + reason, ifItFails (where to take it: repair café, cobbler, tailor, authorised service, e-waste).`,
  });
}

// ---------- 3. Disposal: right bin for your region (local-first, rules from Remote Config) ----------

export interface Disposal {
  stream: 'donate' | 'resell' | 'recycle' | 'compost' | 'ewaste' | 'hazardous' | 'landfill';
  why: string;
  prep: string[];
  instructions: string[];
}

export function disposal(t: Triage, region: string): Promise<AIResult<Disposal>> {
  const rules = settings.disposalRules[region] ?? settings.disposalRules.generic;
  return runJson<Disposal>({
    task: 'disposal',
    route: 'local-first',
    schema: obj({
      stream: { type: 'string', enum: ['donate', 'resell', 'recycle', 'compost', 'ewaste', 'hazardous', 'landfill'] },
      why: str,
      prep: strArr,
      instructions: strArr,
    }),
    prompt: `Item that can't be eaten or repaired: ${t.item} (${t.category}; materials: ${t.materials.join(', ')}; condition: ${t.condition}).
Local rules: ${rules}
Pick the BEST end-of-life stream, preferring donate/resell > recycle/compost > ewaste/hazardous drop-off > landfill (last resort).
Return JSON: stream, why (one sentence), prep[] (e.g. rinse, remove lid, tape battery terminals; max 3), instructions[] (where/how, max 3).`,
  });
}

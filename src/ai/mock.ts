/**
 * DEMO MODE ONLY — used when no Firebase config is present, so the UI can be explored offline.
 * Real builds never touch this file's data; every badge in demo mode is labelled "DEMO".
 */
import type { RunOptions } from './hybrid';

type Kind = 'spinach' | 'bread' | 'cable' | 'zipper' | 'battery' | 'jeans' | 'generic-food' | 'generic-object';

function kindOf(text: string): Kind {
  const t = text.toLowerCase();
  if (/spinach|greens|lettuce|herb|wilt/.test(t)) return 'spinach';
  if (/bread|loaf|bun|stale/.test(t)) return 'bread';
  if (/cable|charger|cord|usb|wire/.test(t)) return 'cable';
  if (/zip/.test(t)) return 'zipper';
  if (/batter/.test(t)) return 'battery';
  if (/jean|shirt|tear|rip|cloth|sock/.test(t)) return 'jeans';
  if (/banana|apple|tomato|rice|milk|food|fruit|veg|leftover/.test(t)) return 'generic-food';
  return 'generic-object';
}

const TRIAGE: Record<Kind, object> = {
  spinach: { category: 'food', item: 'wilting spinach', condition: 'Leaves are limp and slightly yellow at the edges, no slime or mould.', confidence: 0.91, estimatedWeightKg: 0.25, estimatedReplacementCostUsd: 3, materials: ['leafy greens'] },
  bread: { category: 'food', item: 'stale sourdough loaf', condition: 'Crust is hard and the crumb is dry; no visible mould.', confidence: 0.88, estimatedWeightKg: 0.5, estimatedReplacementCostUsd: 5, materials: ['bread'] },
  'generic-food': { category: 'food', item: 'overripe bananas', condition: 'Peels are mostly brown, flesh soft but not leaking or fermented.', confidence: 0.86, estimatedWeightKg: 0.45, estimatedReplacementCostUsd: 2, materials: ['fruit'] },
  cable: { category: 'object', item: 'frayed USB-C charging cable', condition: 'Outer jacket is split near the connector; inner braid visible, still charges intermittently.', confidence: 0.84, estimatedWeightKg: 0.05, estimatedReplacementCostUsd: 15, materials: ['copper', 'PVC', 'aluminium'] },
  zipper: { category: 'object', item: 'backpack with split zipper', condition: 'Zip teeth separate behind the slider; teeth themselves intact.', confidence: 0.8, estimatedWeightKg: 0.9, estimatedReplacementCostUsd: 45, materials: ['nylon', 'polyester', 'zinc alloy'] },
  battery: { category: 'object', item: 'used AA alkaline batteries', condition: 'Depleted; no leakage visible.', confidence: 0.9, estimatedWeightKg: 0.1, estimatedReplacementCostUsd: 4, materials: ['zinc', 'manganese dioxide', 'steel'] },
  jeans: { category: 'object', item: 'jeans with torn knee', condition: 'Horizontal tear about 5 cm across the knee; fabric around it is sound.', confidence: 0.87, estimatedWeightKg: 0.6, estimatedReplacementCostUsd: 40, materials: ['cotton denim'] },
  'generic-object': { category: 'object', item: 'desk lamp that will not turn on', condition: 'No light when switched on; cable and plug look intact.', confidence: 0.55, estimatedWeightKg: 1.2, estimatedReplacementCostUsd: 25, materials: ['steel', 'plastic', 'copper'] },
};

const FOOD: Record<string, object> = {
  spinach: { verdict: 'use_now', safetyNote: 'Discard any leaves that are slimy or smell sour; limp is fine.', useByDays: 1, recipe: { title: 'Garlicky spinach & egg scramble', minutes: 10, ingredients: ['wilting spinach', '2 eggs', '1 garlic clove', 'oil', 'salt & pepper'], steps: ['Wash and roughly chop the spinach.', 'Fry sliced garlic in oil for 30 seconds.', 'Add spinach and wilt for 1–2 minutes.', 'Pour in beaten eggs and stir gently until just set.', 'Season and serve on toast.'] }, storageTip: 'Revive limp greens in iced water for 10 minutes; store with a paper towel in a sealed box.' },
  bread: { verdict: 'use_now', safetyNote: 'Check for fuzzy spots — if any mould, bin the whole loaf.', useByDays: 3, recipe: { title: 'Crispy garlic croutons', minutes: 15, ingredients: ['stale bread', '2 tbsp oil', 'garlic powder', 'salt', 'dried herbs'], steps: ['Cut bread into 2 cm cubes.', 'Toss with oil, garlic powder, herbs and salt.', 'Bake at 190°C / 375°F for 10–12 minutes, shaking once.', 'Cool and store airtight for up to a week.'] }, storageTip: 'Slice and freeze bread you won\'t finish in 2 days — toast straight from frozen.' },
  'generic-food': { verdict: 'use_now', safetyNote: 'Brown peels are fine; discard if leaking, fizzy or mouldy.', useByDays: 2, recipe: { title: 'Three-ingredient banana pancakes', minutes: 12, ingredients: ['2 overripe bananas', '2 eggs', 'pinch of cinnamon'], steps: ['Mash bananas until smooth.', 'Whisk in eggs and cinnamon.', 'Cook small ladlefuls in a lightly oiled pan, 1–2 min per side.'] }, storageTip: 'Peel, slice and freeze overripe bananas for smoothies and baking.' },
};

const REPAIR_QUICK: Record<string, object> = {
  cable: { fixable: true, difficulty: 'easy', confidence: 0.82, diagnosis: 'Strain-relief failure: the jacket split where it flexes at the connector.', tools: ['heat-shrink tubing or self-fusing silicone tape', 'hair dryer or lighter'], steps: ['Unplug the cable from everything.', 'Slide 3 cm of heat-shrink over the split (cut lengthwise and wrap if it won\'t fit over the plug).', 'Shrink it with gentle heat until snug.', 'Add a spring from an old pen around the joint for extra strain relief.', 'Test charging; stop using it if it gets warm.'], timeMinutes: 10, fixCostUsd: 1, worthFixing: true, reason: 'A $1 fix saves a $15 cable and keeps copper and plastic out of e-waste.', safetyWarning: 'If inner wires are exposed or the plug gets hot, retire it to e-waste instead.' },
  zipper: { fixable: true, difficulty: 'easy', confidence: 0.78, diagnosis: 'The slider has worn loose so it no longer presses the teeth together.', tools: ['pliers'], steps: ['Move the slider to the bottom of the zip.', 'Gently squeeze the back of the slider (both sides) with pliers, a little at a time.', 'Test by zipping up; repeat with small squeezes until teeth stay closed.'], timeMinutes: 5, fixCostUsd: 0, worthFixing: true, reason: 'A 5-minute squeeze saves a $45 backpack.', safetyWarning: '' },
  jeans: { fixable: true, difficulty: 'medium', confidence: 0.74, diagnosis: 'Fabric fatigue tear; surrounding denim is strong enough for a patch.', tools: ['iron-on denim patch or scrap fabric', 'needle and thread', 'iron'], steps: ['Trim loose threads around the tear.', 'Place a patch inside the leg, covering the tear by 2 cm on all sides.', 'Iron on, or tack in place.', 'Sew back-and-forth across the tear (sashiko-style or zigzag) to secure.'], timeMinutes: 30, fixCostUsd: 3, worthFixing: true, reason: 'Repairing denim avoids ~0.6 kg of textile waste and the huge water footprint of new jeans.', safetyWarning: '' },
  battery: { fixable: false, difficulty: 'hard', confidence: 0.92, diagnosis: 'Single-use alkaline cells cannot be recharged safely.', tools: [], steps: [], timeMinutes: 0, fixCostUsd: 0, worthFixing: false, reason: 'Not repairable — but they must not go in the household bin.', safetyWarning: 'Never try to recharge alkaline batteries.' },
  'generic-object': { fixable: true, difficulty: 'medium', confidence: 0.45, diagnosis: 'Possibly a dead bulb, loose bulb, or a faulty switch.', tools: ['replacement bulb'], steps: ['Unplug the lamp.', 'Try a known-good bulb.', 'Check the bulb is screwed in firmly.'], timeMinutes: 10, fixCostUsd: 3, worthFixing: true, reason: 'Most lamps fail at the bulb or switch, both cheap to replace.', safetyWarning: 'Unplug before touching the bulb socket.' },
};

const REPAIR_DEEP = {
  diagnosis: 'Most likely the bulb; if a new bulb doesn\'t work, the in-line rocker switch has failed (very common on desk lamps).',
  safetyWarnings: ['Unplug the lamp before every step.', 'If the cable insulation is cracked anywhere, replace the whole cord.'],
  tools: ['known-good bulb', 'small Phillips screwdriver', 'multimeter (optional)'],
  parts: [{ name: 'Replacement bulb', approxCostUsd: 3 }, { name: 'In-line rocker switch', approxCostUsd: 4 }],
  steps: [
    { title: 'Rule out the bulb', detail: 'Unplug, swap in a bulb you know works, and test. About half of "dead lamp" cases end here.' },
    { title: 'Check the socket tab', detail: 'Unplugged: gently lift the brass tab at the bottom of the socket ~2 mm with a screwdriver so it touches the bulb.' },
    { title: 'Open the switch', detail: 'Unscrew the in-line switch housing. Look for a burnt contact or a loose wire.' },
    { title: 'Replace the switch', detail: 'Note which wire goes where, move them one at a time to the new switch, tighten the screws, close the housing.' },
    { title: 'Test safely', detail: 'Plug in, switch on. If it flickers, buzzes or smells hot, unplug and take it to a repair café.' },
  ],
  timeMinutes: 25,
  fixCostUsd: 7,
  worthFixing: true,
  reason: '$7 in parts vs $25 new — and 1.2 kg of metal and plastic stays out of landfill.',
  ifItFails: 'Take it to a local repair café or an electrician; if beyond repair, drop it at an e-waste collection point.',
};

const DISPOSAL: Record<string, object> = {
  battery: { stream: 'hazardous', why: 'Batteries contain metals that leach and can start fires in bin lorries.', prep: ['Tape the terminals', 'Keep them dry in a jar until drop-off'], instructions: ['Take to a battery collection box (supermarkets, electronics stores).', 'Never put them in household or recycling bins.'] },
  'generic-food': { stream: 'compost', why: 'Food that can\'t be eaten still makes good compost instead of landfill methane.', prep: ['Remove any packaging or stickers'], instructions: ['Green bin / food caddy, or a home compost heap.'] },
  default: { stream: 'ewaste', why: 'Contains metals and plastics that can be recovered.', prep: ['Remove batteries if any'], instructions: ['Take to an e-waste drop-off or retailer take-back scheme.'] },
};

const MEAL_PLAN = {
  days: [
    { day: 'Day 1', meal: 'Spinach & egg fried rice', uses: ['wilting spinach'], quickSteps: 'Stir-fry day-old rice with garlic, add spinach and egg, season with soy.' },
    { day: 'Day 2', meal: 'Panzanella-style bread salad', uses: ['stale sourdough loaf'], quickSteps: 'Toast bread cubes, toss with tomatoes, onion, olive oil and vinegar.' },
    { day: 'Day 3', meal: 'Banana oat bake', uses: ['overripe bananas'], quickSteps: 'Mash bananas with oats and milk, bake 25 minutes for breakfasts all week.' },
  ],
  tips: ['Keep a "use first" box at eye level in the fridge.', 'Freeze bread and bananas before they turn.', 'Plan one "fridge clear-out" meal each week.'],
};

export async function mockRun<T>(opts: RunOptions): Promise<T> {
  await new Promise((r) => setTimeout(r, opts.route === 'cloud-first' ? 1400 : 500));
  // Only look at the item name and the person's note, not the instruction text around them.
  const item = opts.prompt.match(/(?:Food item|Item[^:\n]*): ([^.(\n]+)/)?.[1] ?? '';
  const note = opts.prompt.match(/note: "([^"]*)"/)?.[1] ?? '';
  const k = kindOf(`${item} ${note}`);
  switch (opts.task) {
    case 'triage':
      return TRIAGE[k] as T;
    case 'food-rescue':
      return (FOOD[k] ?? FOOD['generic-food']) as T;
    case 'repair-quick':
      return (REPAIR_QUICK[k] ?? REPAIR_QUICK['generic-object']) as T;
    case 'repair-deep':
      return REPAIR_DEEP as T;
    case 'disposal':
      return (DISPOSAL[k] ?? DISPOSAL.default) as T;
    case 'meal-plan':
      return MEAL_PLAN as T;
    default:
      throw new Error(`no mock for ${opts.task}`);
  }
}

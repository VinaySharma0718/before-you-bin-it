# Before You Bin It 🗑️➡️♻️

**The last stop before the bin.** Point your camera at anything you're about to throw away (wilting spinach, a frayed charger, a split zipper) and the app helps you **eat it**, **fix it**, or **bin it right**. Every decision goes into a personal impact ledger: kg kept out of the bin, CO₂e avoided, money saved.

Built on **Firebase AI Logic hybrid inference**. Quick, private checks run **on-device with Gemini Nano in Chrome**. Heavy jobs go to **Gemini in the cloud**. If on-device isn't available, everything falls back to the cloud automatically.

> **Live:** https://before-you-bin-it-3073-ec181.web.app · License: Apache 2.0 · Platform: Web (Chrome), installable PWA

---

## Why

- About **one third of all food produced is wasted**, much of it in homes, and a lot of it is just "a bit wilted" or "a bit stale".
- **E-waste and textiles** are among the fastest-growing waste streams. Many items are thrown out over a $1 fix: a frayed cable, a loose zipper slider, a torn knee.
- The decision is made in **about 10 seconds, standing over the bin**. Existing tools answer only one question ("is this recyclable?") and only after you've already decided to throw it away.

Before You Bin It moves the question earlier, to whether the thing can still be used. It answers fast enough to matter in that moment, and it answers privately: photos of your fridge and your stuff stay on your device.

## What it does

| Step | What happens | Where it runs |
|---|---|---|
| 📷 **Identify** | Photo and/or note → item, condition, weight and replacement-cost estimate | 🔒 on-device first |
| 🍽️ **Food rescue** | Safe to eat? Recipe that uses it today, storage tip, or save to the *use-soon shelf* | 🔒 on-device first |
| 🔧 **Quick fix** | Diagnosis, ≤5-step fix, fix-vs-replace verdict, safety warnings | 🔒 on-device first |
| ⬆️ **Escalation** | If the quick check's confidence is below a **Remote Config threshold** or the job is rated hard, the app escalates to the cloud for a detailed repair-café-style guide | ☁️ cloud |
| 🥫 **Meal plan** | Multi-day plan that uses everything on the use-soon shelf, most urgent first | ☁️ cloud first |
| ♻️ **Bin it right** | Best end-of-life stream (donate > recycle/compost > e-waste/hazardous > landfill) using **local rules served from Remote Config** (India SWM 2016, US, UK, generic) | 🔒 on-device first |
| 📊 **Impact** | kg diverted, CO₂e avoided, $ saved, diversion rate, plus **how many AI calls ran on-device vs cloud** | stored in Firestore |

**The experience:** a live camera viewfinder with a scanning laser, an animated route showing whether Gemini Nano (device) or Gemini (cloud) is thinking, verdict stamps (EAT IT / FIX IT), confetti when you rescue something, a use-soon shelf with freshness rings, and an impact screen with levels, achievements, a diversion ring and real-world equivalents (km not driven, phone charges, meals). A header meter counts on-device vs cloud calls live.

Every AI result shows a badge, **🔒 On-device · 420 ms** or **☁️ Cloud · 1.3 s**, so you can see where it ran.

**🔒 Private mode** forces `ONLY_ON_DEVICE`: nothing ever leaves the browser. Going **offline** switches to on-device only automatically.

## How Firebase AI Logic hybrid inference is used

All AI goes through one function, [`runJson`](src/ai/hybrid.ts):

```ts
const model = getGenerativeModel(ai, {
  mode,                                   // chosen per task, see below
  onDeviceParams: {
    createOptions: { expectedInputs: [{ type: 'text' }, { type: 'image' }] },
    promptOptions: { responseConstraint: schema },     // JSON schema on-device
  },
  inCloudParams: {
    model: settings.cloudModel,                         // from Remote Config
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema },
  },
});
const res = (await model.generateContent(parts)).response;
res.inferenceSource; // 'on_device' | 'in_cloud'  → the badge + impact stats
```

**Routing policy** (`resolveMode`):

| Situation | InferenceMode |
|---|---|
| Quick task (identify, food, quick fix, disposal) | `PREFER_ON_DEVICE` |
| Heavy task (detailed repair guide, meal plan) | `PREFER_IN_CLOUD` |
| Private mode on, or browser offline | `ONLY_ON_DEVICE` |
| Nano present but fails on this input | app retries `ONLY_IN_CLOUD` (shown as a fallback badge) |

**Confidence-based escalation** ([`src/ui/scan.ts`](src/ui/scan.ts)): the on-device model reports its own confidence. Below `repair_escalation_confidence` (Remote Config, default 0.65), the app calls the stronger cloud model with the on-device diagnosis as context. So the cloud is used only when it adds value.

The same JSON schema constrains output on both sides, so the UI never cares which model answered.

## Firebase products used

| Product | Used for |
|---|---|
| **Firebase AI Logic** (Gemini Developer API backend) | Hybrid on-device/cloud inference for every AI feature |
| **App Check** (reCAPTCHA Enterprise, debug token for judging) | Protects the AI Logic endpoint; required by AI Logic |
| **Authentication** (anonymous) | Zero-friction, per-user private data |
| **Cloud Firestore** (persistent offline cache) | Impact ledger and use-soon shelf at `users/{uid}/…`; works offline and syncs later |
| **Remote Config** | Escalation threshold, cloud model names, CO₂ factors, regional disposal rules |
| **Hosting** | Serves the PWA |

Photos are **never uploaded to storage**. They're sent only to the model for that one request (and not at all when it runs on-device).

## Run it

### 1. Demo mode (no setup)

```bash
npm install
npm run dev
```

With no Firebase config the app runs in **demo mode**: canned AI answers (labelled `DEMO`) and local storage. Use this to explore the UI. If you already have a `.env`, run `npm run dev:demo` to force demo mode.

### 2. Real mode with Firebase

1. Create a Firebase project. In the console, open **AI Logic** → *Get started* → choose the **Gemini Developer API**.
2. **Add a Web app** and copy its config into `.env` (see [`.env.example`](.env.example)).
3. **App Check**: register the web app with **reCAPTCHA Enterprise** and put the site key in `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`. For local testing set `VITE_APPCHECK_DEBUG=true`, run the app, copy the debug token printed in the browser console, and add it under *App Check → Manage debug tokens*. You can also put it in `VITE_APPCHECK_DEBUG_TOKEN`.
4. **Authentication** → enable **Anonymous** sign-in.
5. **Firestore** → create a database, then deploy the rules and Remote Config template:
   ```bash
   npm i -g firebase-tools
   cp .firebaserc.example .firebaserc   # set your project id
   firebase deploy --only firestore:rules,remoteconfig
   ```
6. `npm run dev` → open http://localhost:5173 in **Chrome**.

### 3. Turn on on-device AI (Gemini Nano in Chrome)

On-device inference uses Chrome's built-in Prompt API. Use desktop Chrome on hardware that meets Chrome's on-device AI requirements. Open the **⚙️ Where does the AI run?** panel in the app: if it says *Not downloaded yet*, press **Download on-device model**. On Chrome versions where the multimodal Prompt API is still behind flags, enable `chrome://flags/#optimization-guide-on-device-model` and `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, then restart.

If Nano isn't available, the app still works fully through the cloud.

### 4. Deploy

```bash
npm run build
firebase deploy --only hosting
```

## Measuring impact

Each logged decision stores item, outcome, estimated weight, CO₂e and money saved. CO₂e = weight × factor: food eaten instead of wasted 2.5 kg/kg (WRAP/FAO range), products kept in use 10 kg/kg, recycling/composting vs landfill 0.3 kg/kg. The factors are tunable in Remote Config and shown in-app under *How we estimate impact*. They're estimates, not audits.

Success metrics: **diversion rate** (share of scanned items not sent to landfill), **kg diverted per active user per month**, and **repair follow-through** (share of "fixable" verdicts later logged as *I fixed it*).

## Project structure

```
src/
  ai/hybrid.ts     Firebase AI Logic hybrid model, routing policy, fallback, call log
  ai/tasks.ts      Prompts + JSON schemas: triage, food rescue, quick/deep repair, disposal, meal plan
  ai/mock.ts       Demo-mode canned answers (only used with no Firebase config)
  firebase.ts      App Check, anonymous Auth, Firestore (offline cache), Remote Config
  store.ts         Impact ledger + use-soon shelf, impact estimation
  ui/              Check (scan) flow, shelf, impact dashboard, engine panel
firestore.rules    Per-user access rules
remoteconfig.template.json
```

## What's next

- **Android app** (Kotlin, Firebase AI Logic + Gemini Nano) sharing the same Firestore ledger and Remote Config.
- Receipt scanning to fill the shelf automatically, with expiry nudges via notifications.
- A map of nearby **repair cafés, tailors, cobblers and e-waste drop-offs**.
- Community mode: share a fix guide that worked, and campus/hostel leaderboards.

## License

[Apache License 2.0](LICENSE)

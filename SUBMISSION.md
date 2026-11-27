# Submission kit

Drafts for both hackathons. Edit them in your own voice before submitting.

---

## Checklist

| | Firebase #BuildHybridAI | Arbiter Hacks V1 (Theme: Rethinking Waste) |
|---|---|---|
| Public repo (GitHub/GitLab) | ☐ | ☐ |
| Open-source license visible in the repo's About section | ☐ Apache-2.0 (`LICENSE`) | — |
| Firebase AI Logic imported **and called** at runtime | ✅ `src/ai/hybrid.ts` | — |
| App Check (debug token OK) | ☐ register token | — |
| Demo video on YouTube, public, English | ☐ ≤ 3 min | ☐ 2–3 min |
| Hosted URL (strongly encouraged) | ☐ `firebase deploy` | optional |
| Written description | ☐ below | ☐ below |
| Waste-problem paragraph + how you'd measure it | — | ☐ below |
| Platform selected | Web (Chrome) | Theme track |
| Deadline | check Devpost | **Dec 20, 2026, 11:00 pm CST** |

> Check both sets of official rules for anything that forbids submitting the same project to another hackathon.

---

## Firebase #BuildHybridAI: description

**Before You Bin It: the last stop before the bin.**

Point your camera at anything you're about to throw away. Before You Bin It tells you whether you can **eat it**, **fix it**, or how to **bin it right**, in the 10 seconds you're standing over the bin.

**How it uses Firebase AI Logic hybrid inference.** Hybrid inference is the core of the product. Every AI call goes through one routing layer built on `getGenerativeModel` with `HybridParams`:

- **Quick, private tasks run on-device** (`PREFER_ON_DEVICE`, Gemini Nano in Chrome): identifying the item from a photo, food-safety checks with a use-it-today recipe, a quick repair diagnosis, and the right disposal stream. Photos of your fridge and belongings never leave the browser when Nano is available.
- **Heavy tasks go to the cloud** (`PREFER_IN_CLOUD`): detailed step-by-step repair guides and multi-day meal plans across everything on your use-soon shelf.
- **Confidence-based escalation:** the on-device model rates its own confidence. Below a threshold served by **Remote Config**, the app escalates to the cloud model and passes along the on-device diagnosis. The cloud is used only when it adds value.
- **Private mode and offline** force `ONLY_ON_DEVICE`. If Nano is present but fails on an input, the app retries in the cloud and labels it as a fallback.
- One JSON schema constrains output on both sides (`responseConstraint` on-device, `responseJsonSchema` in cloud), so the UI is identical whichever model answered. `response.inferenceSource` drives an "🔒 On-device / ☁️ Cloud" badge on every result and an impact panel showing the on-device share and latency.

**Other Firebase products:** App Check (reCAPTCHA Enterprise / debug token), anonymous Authentication, Cloud Firestore with persistent offline cache (impact ledger and use-soon shelf, works offline), Remote Config (escalation threshold, model names, CO₂ factors, regional disposal rules for India/US/UK), Hosting.

**Features:** photo or text check · food rescue with recipes and storage tips · use-soon shelf with cloud meal planning · quick on-device fixes and escalated cloud repair guides with safety rules · local disposal guidance · impact dashboard (kg diverted, CO₂e, $ saved, diversion rate) · private mode · installable PWA that works offline.

**Value proposition:** most waste tools answer "is this recyclable?" after you've already decided to throw something away. We move the question earlier, to whether the thing can still be used, and answer it fast and privately enough to change the decision. On-device AI makes it instant, private and offline-capable. The cloud makes the hard answers good.

---

## Arbiter Hacks: description

**What it does.** Before You Bin It is a web app (installable PWA) for the moment you're about to throw something away. Snap a photo or type a description. AI identifies the item and sends it down one of three paths: **food rescue** (is it safe, a recipe that uses it today, or save it to a use-soon shelf with a multi-day meal plan), **repair** (diagnosis, step-by-step fix, fix-vs-replace verdict, safety warnings), or **bin it right** (donate, recycle, compost, e-waste or hazardous drop-off, following your region's rules). Every decision is logged to a personal impact ledger: kg kept out of the bin, CO₂e avoided, money saved, diversion rate.

**How we built it.** TypeScript + Vite front end. Firebase AI Logic hybrid inference runs quick checks on-device with Gemini Nano in Chrome (private, instant, offline) and escalates hard repairs and meal planning to Gemini in the cloud when the on-device model's confidence is low. Firestore with offline persistence stores the ledger. Anonymous Auth keeps it private. Remote Config serves regional disposal rules, CO₂ factors and the escalation threshold. App Check protects the AI endpoint.

**What's next.** An Android app sharing the same backend; receipt scanning to auto-fill the shelf with expiry reminders; a map of repair cafés, tailors and e-waste drop-offs; campus and hostel challenges.

### Theme Track paragraph: the waste problem and how we'd measure it

We target **avoidable household waste at the moment of disposal**: edible food thrown out because it looks past its best, and products binned over small, fixable faults (frayed cables, broken zippers, torn clothing, dead lamps). These items are usually still usable. People throw them out because in the 10 seconds over the bin they don't know a safe recipe, a $1 fix, or the right drop-off point. Before You Bin It gives that answer in those 10 seconds. We'd measure success with three metrics logged automatically in the app: (1) **diversion rate**, the share of scanned items not sent to landfill (target over 70%); (2) **kg diverted and CO₂e avoided per active user per month**, using published factors (≈2.5 kg CO₂e per kg of food not wasted); and (3) **repair follow-through**, the share of "fixable" verdicts later marked "I fixed it". A two-week pilot in a college hostel or apartment block, compared against a bin audit taken before the pilot, would validate the in-app numbers.

---

## Demo video script (≈2:45)

| Time | Shot | Say |
|---|---|---|
| 0:00–0:15 | You at a kitchen bin holding wilted spinach and a frayed charger | "Every day we throw out things that are still usable, because in the ten seconds over the bin we don't know what else to do with them." |
| 0:15–0:30 | App home screen | "Before You Bin It is the last stop before the bin. Snap it, and it tells you whether to eat it, fix it, or bin it right." |
| 0:30–1:00 | Photo of spinach → result with 🔒 On-device badge → recipe → *Save to shelf* | "This ran on-device with Gemini Nano through Firebase AI Logic, so it's instant and the photo never left my laptop." |
| 1:00–1:40 | Frayed charger → quick fix on-device. Then a lamp → **⬆️ Escalating to cloud** → detailed guide with ☁️ badge | "Simple fixes stay on-device. When the local model isn't confident (the threshold comes from Remote Config), it escalates to Gemini in the cloud for a full repair guide." |
| 1:40–2:00 | Toggle 🔒 Private mode / turn off Wi-Fi → still works | "Private mode forces everything on-device, and it works offline." |
| 2:00–2:15 | Dead batteries → hazardous drop-off, switch region to IN | "If it can't be saved, it tells you the right bin, using local rules served from Remote Config." |
| 2:15–2:35 | Shelf → *Plan meals* (cloud) → Impact dashboard | "The shelf plans meals around what's expiring, and the impact page shows kg kept out of the bin, CO₂ avoided, and how much AI ran on-device versus cloud." |
| 2:35–2:45 | Architecture slide | "Firebase AI Logic hybrid inference, App Check, Auth, Firestore and Remote Config. Open source under Apache 2.0." |

**Tips:** record in Chrome with Gemini Nano ready so the 🔒 badges show. Use real objects. Keep the camera on the screen during results.

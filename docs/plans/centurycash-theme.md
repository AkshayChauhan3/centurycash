# CenturyCash name and light theme
Status: done | Last updated: 24 Dec 2026, 21:29 IST | Latest round: 🟧 UPDATE 3 | Open items: none

Read now: nothing is needed from you.

| Round | When | Why | What changed |
|---|---|---|---|
| 🟦 UPDATE 1 | 24 Dec 2026, 21:21 IST | Your request | Whole file |
| 🟩 UPDATE 2 | 24 Dec 2026, 21:23 IST | You chose B, built | D1, section 5 |
| 🟧 UPDATE 3 | 24 Dec 2026, 21:29 IST | Your feedback: too much colour | D1, AC2, E2 to E4, section 5 |

## 1. Problem and scope
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 21:21 IST

**In one sentence:** the app should be called CenturyCash everywhere people see its name, and look indigo and easy on the eyes.

- **Now:** the name is "Hisab", with a grey-blue theme and a navy accent.
- **Not included:** new features, layout changes, and renaming the project folder.

## 2. Decision

**D1 — answered: the look**

Both use a soft lavender page, white panels, indigo buttons and an indigo panel for the total balance.
- A: white side menu. Lighter and quieter.
- B (recommended): deep indigo side menu on computers. Stronger identity, and the white panels stand out. Phones look the same as A.

**Your answer:** ~~B~~ <mark>Light and minimal: light menu, light purple accents, light green cash in, light red cash out</mark>

🟧 **CHANGED · UPDATE 3** · 24 Dec 2026, 21:29 IST · because you asked for a light, minimal look

- <mark>Dark mode is removed. The app stays light on every device.</mark>
- <mark>Buttons use a pale fill with darker text of the same colour, so they stay readable.</mark>
- <mark>The pale chart bars are close for some colour-blind people. Cash in goes up, cash out goes down, and the values are also shown as text and in a table.</mark>

🟩 **CHANGED · UPDATE 2** · 24 Dec 2026, 21:23 IST · because of your answer to D1

**Decided, because the answer is clear**
- Cash in stays green and cash out stays red. Making them indigo would hide their meaning.
- "CenturyCash" is written the same way in all three languages, because it is a brand name.
- "Lock hisab" keeps the word hisab. There it means the settled account, not the app.
- The hidden login address (`@hisab.invalid`) stays, because changing it would break existing logins. Nobody sees it.

## 3. Done when

| ID | Check |
|---|---|
| AC1 | CenturyCash shows on login, the side menu, browser tabs, the phone home screen and in the guides |
| AC2 | ~~Indigo theme on every screen, in light and dark mode~~ <mark>Light purple theme on every screen, also when the device is in dark mode</mark> |
| AC3 | All text passes contrast rules, and cash in and out stay distinct for colour-blind people |
| AC4 | Existing logins and data still work |

## 4. Edge cases

| ID | Case | Expected |
|---|---|---|
| E1 | Long name on a 320 px phone and in the side menu | Fits without cutting or sideways scrolling |
| E2 | Total balance below zero on the ~~indigo~~ <mark>light purple</mark> panel | The warning stays readable<mark>, and a very large amount fits on a 320 px phone</mark> |
| E3 | ~~Dark mode~~ <mark>Device set to dark mode</mark> | ~~Its own indigo shades, not the light ones reversed~~ <mark>Stays light</mark> |
| E4 | ~~Keyboard focus ring on the deep indigo menu~~ | <mark>No longer applies; the menu is light</mark> |

🟧 **CHANGED · UPDATE 3** · 24 Dec 2026, 21:29 IST · because you asked for a light, minimal look

Not affected: money, dates, permissions, locking and stored data.

## 5. Steps

| Step | Change | Files | Test |
|---|---|---|---|
| 1 | Name | `web/src/i18n/*.ts`, `web/index.html`, `manifest.webmanifest`, `api/app/main.py`, `README.md`, `docs/deploy.md` | Browser tests look for CenturyCash (AC1, E1) |
| 2 | Theme colours, side menu, balance panel | `web/src/index.css`, `App.tsx`, `Dashboard.tsx`, `ui.tsx` | Automatic accessibility check on every screen, light and dark (AC2, AC3, E2 to E4) |
| 3 | Indigo app icon | `web/public/` | Look at it |
| 4 | Run all web and browser tests, look at the screens, commit | | AC4 |

🟩 **NEW · UPDATE 2** · 24 Dec 2026, 21:23 IST · All steps done. 30 web and 3 browser tests pass, covering AC1 to AC4 and E1 to E4. The accessibility check ran on every page in light and dark mode.

🟧 **NEW · UPDATE 3** · 24 Dec 2026, 21:29 IST · Light theme built. 30 web and 3 browser tests pass, including the accessibility check on every page.

**Undo:** each theme is one commit, so either can be reverted alone.

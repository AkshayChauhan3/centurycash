# Hisab: cash in / cash out app
Status: Stage 6 (Build), built and tested on this computer, not online yet | Last updated: 24 Dec 2026, 20:56 IST | Latest round: 🟩 UPDATE 8 | Open items: phone speech test, Google Cloud setup

Read now: the ⚠️ box, then everything tagged 🟩 UPDATE 8.

| Round | When | Why | What changed |
|---|---|---|---|
| 🟦 UPDATE 1 | 24 Dec 2026, 19:30 IST | Stage 1, first draft | Sections 1 to 4, Q1 to Q4, A1 to A8 |
| 🟩 UPDATE 2 | 24 Dec 2026, 19:31 IST | Your answers to Q1 to Q4 | AC5, AC9, E19, A4, section 11, section 12 |
| 🟧 UPDATE 3 | 24 Dec 2026, 20:19 IST | Your AC9 edit, your answers on A1 to A8, Stage 2 | AC9, AC12, AC13, E19, E22 to E25, sections 5, 11, 12 |
| 🟪 UPDATE 4 | 24 Dec 2026, 20:21 IST | Your answers to Q5 to Q7, Stage 3 | Section 5 (totals note), section 6, E26, E27, sections 11, 12 |
| 🟥 UPDATE 5 | 24 Dec 2026, 20:25 IST | Your answers to D1 to D6 and R1, Stage 4 | Section 6 (answers), E28, sections 7, 8, 9, 11, 12 |
| 🟨 UPDATE 6 | 24 Dec 2026, 20:27 IST | Your answers to Q8 and Q9, Stage 5 dry run | Steps 1.2, 2.2, 3.2, 4.1, 5.2; E29; sections 8, 9, 10, 11, 12 |
| 🟦 UPDATE 7 | 24 Dec 2026, 20:31 IST | Plan approved, step 1.1 built | Section 7 (step 1.1 result) |
| 🟩 UPDATE 8 | 24 Dec 2026, 20:56 IST | You asked for all steps, admin login from env, and user PINs | D2, sections 7, 10 and 12 |

> ## ⚠️ NEEDS YOUR ATTENTION (2 open)
> | ID | What I need | Where | My recommendation |
> |---|---|---|---|
> | 1.2 🔶 | Free Firebase project, then speak Gujarati on both phones | docs/deploy.md, part 1 | Do this first; it decides D3 |
> | 5.2, 6.2 | Billing, Google Cloud CLI, deploy | docs/deploy.md, parts 2 to 6 | After the phone test |

## 1. Context and background
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 19:30 IST · Stage 1

- The project folder is empty. There is no existing code or data to migrate.
- Several people handle cash for one owner. The owner needs one place that shows who took or gave cash, from which account, and why.
- Already on this machine: Python 3.14, Node 22, Java 25, Firebase CLI, uv, Docker. Java and the Firebase CLI should let us run the Firebase emulator (a local copy of Firebase) for tests.

## 2. Problem, goal and scope
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 19:30 IST · Stage 1

**Problem in one sentence:** the admin needs a trusted cash record across many accounts and users, which cannot change after the hisab is settled.

**Example:** Admin creates the account "Shop Cash" and assigns Ramesh. Ramesh taps Cash out, enters ₹500, and speaks the note "ચા નાસ્તો". Admin sees it on the dashboard. At month end admin locks the hisab, and that entry can no longer change.

| Who | Can do |
|---|---|
| Admin | Manage accounts and users, assign accounts, add entries, see and edit all entries, filter, lock hisab |
| User | Add entries in assigned accounts, see and edit their own entries |

**In scope:** login, accounts, users, assignment, entries, voice notes, read aloud, 3 languages, dashboard, filters, locking.

**Out of scope for version 1:** GST, invoices, double-entry accounting, bank sync, multiple currencies, receipt photos, offline entry, transfers between accounts, PDF or Excel export.

## 3. Baseline and acceptance criteria
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 19:30 IST · Stage 1

**Baseline:** nothing exists today.

| ID | Done when |
|---|---|
| AC1 | Admin can log in and create, rename and deactivate cash accounts |
| AC2 | Admin can create a user and assign one or many accounts; the user sees only those accounts |
| AC3 | Admin and users can save cash in and cash out with amount, date, account and note |
| AC4 | A note can be spoken in English, Hindi or Gujarati, and corrected before saving |
| AC5 | ~~A note can be read aloud in the chosen voice language (exact behaviour: Q4)~~ <mark>A speaker button on each entry reads its type, amount and note in the chosen voice language</mark> |
| AC6 | All screens work in the 3 languages; screen language and voice language are separate settings and are remembered |
| AC7 | A user gets only their own entries, even when calling the API directly |
| AC8 | Admin can filter by account, user, date range and type; totals always match the filtered list |
| AC9 | <mark>Admin</mark> dashboard shows total balance, cash in, cash out, balance per account and recent entries. <mark>A user's home shows only their own cash in and cash out totals and entries</mark><mark>, plus the balance of any account where admin has allowed that user to see it</mark> |
| AC10 | Admin can edit any unlocked entry; a user can edit only their own unlocked entry |
| AC11 | A locked entry cannot be edited or deleted by anyone, including admin, in the screen or the API |
| AC12 | <mark>Admin can switch balance visibility on or off for each user on each assigned account. The API leaves the balance out when it is off</mark> |
| AC13 | <mark>A lock cannot be reopened. Before locking, admin sees the period totals and must confirm that it is permanent</mark> |

**Exception since 24 Dec 2026, 22:54 IST:** the admin's "Clear all data" button deletes locked records too, by your choice. See [clear-data.md](clear-data.md), Q2.

🟩 **CHANGED · UPDATE 2** · 24 Dec 2026, 19:31 IST · AC5 because of your answer to Q4; AC9 because of Q3

🟧 **CHANGED · UPDATE 3** · 24 Dec 2026, 20:19 IST · AC9 and AC12 because of your edit to AC9; AC13 because of your answer to A7

## 4. Requirements, edge cases, failure cases
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 19:30 IST · Stage 1

**Non-functional**
- Security: FastAPI checks role, account assignment, ownership and lock on every request. Hiding a button is not security.
- Money: stored as whole paise (₹10.50 = 1050), so there are no decimal rounding errors.
- History: each edit records who, when, and the old and new values.
- Speed: lists load in pages; the dashboard must not read every entry on each visit, because Firestore bills per document read.
- Clarity: large buttons, green for cash in and red for cash out, always with a label and icon as well as colour. Animation is short and respects the reduced-motion setting.

**Edge cases**

| ID | Case | Expected behaviour |
|---|---|---|
| E1 | Amount empty, zero, negative, or more than 2 decimals | Rejected with a clear message |
| E2 | Very large amount | Rejected above a fixed limit (₹99,99,99,999) |
| E3 | No accounts, users or entries yet | Helpful empty screen with the next action |
| E4 | User has no assigned account | "Ask your admin to assign an account"; cannot add entries |
| E5 | Entry near midnight or month end | The entry date is a calendar date in India time |
| E6 | Future date | Rejected |
| E7 | Save tapped twice, or retried after a timeout | Only one entry is created |
| E8 | New or edited entry dated inside a locked period | Rejected, because it would change a settled balance |
| E9 | Admin locks while a user is saving an edit | One wins completely; a locked entry never changes afterwards |
| E10 | Two people edit the same entry | The second save is told the entry changed and must reload |
| E11 | User removed from an account that has their entries | Can still see those entries, but cannot add or edit there |
| E12 | User deactivated | Blocked from the next request; old entries stay with their name |
| E13 | Account deactivated | No new entries; history and totals remain |
| E14 | User requests another user's entry by ID | "Not found", with no details leaked |
| E15 | Microphone denied, or speech not supported | Typing still works, with a clear message |
| E16 | Speech is wrong or mixes languages | Text is editable; nothing saves automatically |
| E17 | Device has no Gujarati or Hindi voice | Clear message; text stays visible |
| E18 | Note empty, very long, or contains HTML | Empty allowed, 500 characters maximum, shown as plain text |
| E19 | Cash out is more than the balance | Allowed ~~with a warning~~ <mark>; only admin sees the negative balance warning</mark><mark>, and also users allowed to see that balance (🟧 UPDATE 3)</mark> (A4) |
| E20 | Thousands of entries | Paged list; totals still correct |
| E21 | Network fails during save | Form keeps its values and offers retry |
| E22 | <mark>Balance permission is switched off, or the user is removed from the account</mark> | <mark>Balance disappears on the next request</mark> |
| E23 | <mark>Admin picks a wrong lock date</mark> | <mark>Future dates are refused; the confirm screen shows the date, entry count and totals, because it cannot be undone</mark> |
| E24 | <mark>New lock date is on or before the current lock date</mark> | <mark>Rejected; a lock only moves forward</mark> |
| E25 | <mark>Admin changes the opening balance after a lock</mark> | <mark>Rejected; it would change the settled balance</mark> |

🟩 **CHANGED · UPDATE 2** · 24 Dec 2026, 19:31 IST · E19 because of your answer to Q3: warning a user would reveal the account balance

🟧 **NEW · UPDATE 3** · 24 Dec 2026, 20:19 IST · E22 because of your edit to AC9; E23 to E25 because locks are permanent (A7)

| ID | Case | Expected behaviour |
|---|---|---|
| E26 | Note is Gujarati but the voice language is Hindi | Note is read by a Gujarati voice (R1) |
| E27 | Speech service fails or is slow | Clear message after 10 seconds; the entry itself is never affected |
| E28 | <mark>Creating a user fails halfway, or the username is taken (🟥 UPDATE 5)</mark> | <mark>No half-made user remains; a taken username gives a clear message</mark> |
| E29 | <mark>Someone saves an entry after admin opens the lock screen but before admin confirms (🟨 UPDATE 6)</mark> | <mark>Lock is refused and the new totals are shown, so admin never locks numbers they did not see</mark> |

🟪 **NEW · UPDATE 4** · 24 Dec 2026, 20:21 IST · E26 and E27 come from the speech design

**Checklist items that do not apply:** old records and migration (new system).

## 5. Breakdown
🟧 **NEW · UPDATE 3** · 24 Dec 2026, 20:19 IST · Stage 2

```
Hisab
├── P1 Foundation      API project, web project, local Firebase, test setup
├── P2 Login           first admin, log in and out, role check        needs P1
├── P3 Accounts        create, rename, opening balance, deactivate    needs P2
├── P4 Users           create, deactivate, assign accounts,
│                      balance permission per account                 needs P3
├── P5 Entries
│   ├── P5a Add and list, with totals and balance                     needs P4
│   └── P5b Edit, delete, change history                              needs P5a
├── P6 Admin view      filters, dashboard                             needs P5
├── P7 Lock            lock up to a date, confirm screen              needs P5
├── P8 Languages       screen language, voice language setting        starts in P1
├── P9 Voice           speech to text, speaker button                 needs P5a, P8
└── P10 Release        polish, animation, accessibility, deploy       needs all
```

**Build order.** Each slice works end to end and can be tried in the browser.

| Slice | Parts | What you can try at the end |
|---|---|---|
| S1 | P1, P2, P3 | Admin logs in and creates "Shop Cash" |
| S2 | P4, P5a | Ramesh logs in, adds ₹500 cash out, and sees only his own entry |
| S3 | P5b, P7 | Edit and delete work, then stop working after a lock |
| S4 | P6 | Admin filters by account and user, and uses the dashboard |
| S5 | P9 | Speak a Gujarati note and hear an entry read aloud |
| S6 | P10 | Finished app, deployed |

- **P8 is part of every slice.** Every screen text goes in a translation file from the first screen, because adding it later means touching every screen again.
- **Totals are built with entries (P5a), not with the dashboard.** ~~Each save must change the entry and its totals together, or they can disagree.~~ <mark>Firestore adds up the entries when asked, so no separate total is stored and totals cannot disagree with entries.</mark>

🟪 **CHANGED · UPDATE 4** · 24 Dec 2026, 20:21 IST · simpler design found in Stage 3
- **S3 is the riskiest slice.** Locking and editing at the same moment (E9, E10) gets its own tests.

## 6. Design decisions
🟪 **NEW · UPDATE 4** · 24 Dec 2026, 20:21 IST · Stage 3

### How it fits together
```
Browser ── log in ──> Firebase Auth
   │                      │ gives a signed token
   └── request + token ──> FastAPI ── checks role, account, owner, lock ──> Firestore
```
The browser never talks to Firestore directly. Firestore rules refuse all direct access, so FastAPI is the only door.

### Decisions for you

🟥 **CHANGED · UPDATE 5** · 24 Dec 2026, 20:25 IST · D1 to D6 and R1 answered; reasons are in section 12

**D1 — answered: frontend**
- A: pages made by FastAPI (Jinja and HTMX). Simplest, only Python. Voice input, animation and keeping a form after a network failure (E21) become hand-written scripts.
- B (recommended): React with TypeScript, Vite and Tailwind. A second codebase, forced by voice, animation, instant language switching and E21.

**Your answer:** B

**D2 — answered: login**
- A: email and password. Simplest, and people can reset their own password. Every user needs an email.
- B (recommended): username and password created by admin. Staff do not need an email; admin resets forgotten passwords. The admin still uses a real email, so they can recover their own login.
- C: phone number and SMS code. No password, but SMS costs money and needs signal at each login.

**Your answer:** B

🟩 **CHANGED · UPDATE 8** · 24 Dec 2026, 20:56 IST · because of your message: <mark>the admin username and password come from the API's env settings. Users get a username and a 6-digit PIN, because Firebase refuses shorter ones. A forgotten admin password is fixed by changing the setting.</mark>

**D3 — answered: speech to text**
- A (recommended): speech built into the browser. Free and little code. Risks: I found no documentation confirming Gujarati, iPhone sources conflict, and Firefox users must type. A small test page in S1 checks Gujarati on your real phones; if it fails, we switch to B.
- B: Google Cloud Speech-to-Text through FastAPI. Gujarati is documented and it behaves the same on every phone. Needs billing and audio recording code. The published standard rate is 60 free minutes a month, then about $0.024 a minute; the rate for the Gujarati model still needs checking.

**Your answer:** A

**D4 — answered: read aloud (text to speech)**
- A: voices installed on the phone. Free, but many devices may have no Gujarati voice (E17).
- B (recommended): Google Cloud Text-to-Speech through FastAPI. It has Gujarati, Hindi and English voices, so every device sounds the same. First 4 million characters a month are free, about 40,000 entries of 100 characters. Needs billing on, and the Firebase project before S5 instead of S6.

**Your answer:** B

**D5 — answered: hosting**
- A (recommended): one Google Cloud Run service in Mumbai serves both FastAPI and the web app. One deploy, one address. The first visit after a quiet time can take a few seconds.
- B: Firebase Hosting for the web app and Cloud Run for FastAPI. Faster first load, but two deploys.

Both need the Firebase Blaze plan (pay as you go, card required). We set a budget alert first.

**Your answer:** A

**D6 — answered: admin dashboard**
- A: total balance, cash in and out for the chosen period, balance per account, totals per user, recent entries, negative balance warnings.
- B (recommended): A, plus a chart of cash in and out for the last 14 days. It shows unusual days quickly.

**Your answer:** B

**R1 — confirmed.** The voice language setting is used for the type and amount. The note itself is read by a voice that matches its script. Example: with voice language Hindi, "₹500 cash out" is spoken in Hindi and "ચા નાસ્તો" in Gujarati. A Hindi voice cannot be relied on to read Gujarati letters.

### Data model (Firestore)

| Collection | Fields |
|---|---|
| `users/{uid}` | name, username, role, active, screen_lang, voice_lang, accounts: `{accountId: {can_see_balance}}` |
| `accounts/{id}` | name, opening_balance_paise, active, locked_through |
| `accounts/{id}/locks/{date}` | who, when, closing totals |
| `entries/{id}` | account_id, user_id, type, amount_paise, date, note, version, deleted, created_at, updated_at |
| `entries/{id}/history/{version}` | action, who, when, old and new values |

### Business rules

| Rule | How it works | Covers |
|---|---|---|
| Balance and totals | Opening balance + cash in − cash out, added up by Firestore when asked. Google bills about 1 read per 1,000 entries added | E20, AC8 |
| Lock check | Saving reads the account's `locked_through` and writes the entry in one transaction (all or nothing). Locking updates the same account record, so one finishes first | E8, E9 |
| Moving an entry | Changing date or account checks both the old and the new date and account | E8 |
| Double save | The browser creates the entry ID once per form; a repeated ID returns the saved entry | E7 |
| Edit conflict | An edit sends the version it started from; a different current version is refused | E10 |
| Access | Every request reads the user record for active, role, accounts and balance permission | E11, E12, E14, E22 |
| Errors | API returns a code such as `ENTRY_LOCKED`; the app shows it in the chosen language | AC6 |

### Screens
- **User:** Home (own totals, allowed balances, two large buttons: Cash in, Cash out), My entries, Settings.
- **Admin:** Dashboard, Entries with filters, Accounts (with Lock hisab), Users (with account and balance switches), Settings.
- **Add entry:** amount first, then account, date (today), and note with a microphone button. The account is preselected when there is only one.
- **Phone:** bottom navigation. **Computer:** side navigation.
- **Look:** fonts that cover Gujarati, Hindi and English; Indian number format (₹1,00,000); short transitions only for opening a form, saving, and changing a filter.
- The frontend skills (layout, typography, colors, motion, writing, accessibility, dataviz) are loaded while building each screen.

### Sources
[Firebase plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans) · [Hosting with Cloud Run](https://firebase.google.com/docs/hosting/cloud-run) · [Speech-to-Text languages](https://docs.cloud.google.com/speech-to-text/docs/speech-to-text-supported-languages) · [Speech-to-Text pricing](https://cloud.google.com/speech-to-text/pricing) · [Text-to-Speech voices](https://docs.cloud.google.com/text-to-speech/docs/voices) · [Text-to-Speech pricing](https://cloud.google.com/text-to-speech/pricing) · [Browser speech support](https://caniuse.com/speech-recognition)

## 7. Steps
🟥 **NEW · UPDATE 5** · 24 Dec 2026, 20:25 IST · Stage 4

I stop after every step, show the result, and wait for your go-ahead.

```
hisab/
├── api/app/        main, auth, accounts, users, entries, locks, reports, speech
├── api/tests/
├── web/src/        pages, components, api client, i18n (en, hi, gu)
├── e2e/            browser tests
├── firebase.json, firestore.rules, firestore.indexes.json
└── Dockerfile
```

| Step | Build | Main files | Check |
|---|---|---|---|
| 1.1 ✅ | API and web projects, local Firebase, rules that refuse direct access | `api/app/main.py`, `web/`, `firebase.json`, `firestore.rules` | Web page shows "API connected"; direct Firestore read is refused |
| 1.2 | Gujarati speech test page<mark>, put online on a free Firebase project. It holds no data</mark> | `web/src/pages/SpeechTest.tsx` | You speak in 3 languages on <mark>an Android phone and an iPhone, in the browser and from the home screen</mark>; we confirm D3 or switch to Google Cloud |
| 1.3 ✅ | First admin command, login, role check | `api/app/auth.py`, `api/scripts/create_admin.py`, Login page | Admin logs in; request without a token gets 401 |
| 1.4 ✅ | App layout, colours, fonts, 3 languages, Settings | `web/src/i18n/`, layout components | Language changes at once and is kept after login again |
| 1.5 ✅ | Accounts: create, rename, opening balance, deactivate | `api/app/accounts.py`, Accounts page | "Shop Cash" with an opening balance |
| 2.1 ✅ | Users: create, reset password, deactivate, assign accounts, balance switch | `api/app/users.py`, Users page | Ramesh sees only his accounts |
| 2.2 ✅ | Add cash in and cash out<mark>; the user's access is checked inside the same transaction as the save</mark> | `api/app/entries.py`, entry form | ₹500 is saved once even on a double tap |
| 2.3 ✅ | Entry list, totals, balance, user Home | `api/app/reports.py`, Home, My entries | Own totals only; balance follows the switch |
| 3.1 ✅ | Edit, delete, change history | `entries.py`, entry details | Edit is recorded; an old version is refused |
| 3.2 ✅ | Lock hisab with permanent confirm screen<mark>; the lock request carries the totals admin saw</mark> | `api/app/locks.py`, Accounts page | Locked entry cannot change, even for admin |
| 4.1 🔶 | Admin entries page with filters | `reports.py`, Entries page, `firestore.indexes.json` | Totals match the filtered list<mark>; every filter also runs once on the real project with sample data</mark> |
| 4.2 ✅ | Dashboard and 14-day chart | `reports.py`, Dashboard page | Numbers match entries counted by hand |
| 5.1 ✅ | Microphone in the note field | `web/src/components/VoiceNote.tsx` | Gujarati note is spoken, corrected and saved |
| 5.2 🔶 | ~~Firebase project,~~ billing, budget alert, speaker button | `api/app/speech.py` | Entry is read aloud, including a mixed-language one |
| 6.1 🔶 | Interface, accessibility and motion review, then fixes | `web/src/` | Works by keyboard, at 360 px width, and with reduced motion |
| 6.2 🔶 | Deploy to Cloud Run in Mumbai, installable web app | `Dockerfile`, `web/public/manifest.webmanifest` | Full example from section 2 on a real phone |

🟨 **CHANGED · UPDATE 6** · 24 Dec 2026, 20:27 IST · 1.2 and 5.2 because of your answer to Q8; 2.2, 3.2 and 4.1 because of the dry run

🟦 **NEW · UPDATE 7** · 24 Dec 2026, 20:31 IST · Step 1.1 done. API tests: 4 passed, including refused direct read and write with and without a login. The web page shows "API connected". Python 3.14 and Java work, so those two dry-run assumptions are proved.

🟩 **NEW · UPDATE 8** · 24 Dec 2026, 20:56 IST · ✅ done, 🔶 built but one part needs you or a live project:

| Step | Still open |
|---|---|
| 1.2 | Speaking on real phones. The page is `/voice-test` |
| 4.1 | Checking the indexes on the real project: `scripts/check_live_queries.py` |
| 5.2 | Hearing the real Google voices. Tested here only with a stand-in |
| 6.1 | Automatic accessibility checks, 320 px width, keyboard and dark mode pass. No screen reader was tried |
| 6.2 | The deploy itself. The container was not built here, because Docker is not running |

**Tests:** 53 API, 30 web and 2 browser tests pass. Saving and locking at the same moment ran 50 times, and both sides won some.

**Small changes from the plan:** browser tests are in `web/e2e`; an account that is not in use refuses edits as well as new entries.

**You will need to do yourself:** ~~speak in step 1.2, and in 5.2 create the Firebase project and add the card.~~ <mark>In 1.2, create the free Firebase project, log in to the Firebase CLI, and speak on both phones. In 5.2, turn on billing with your card and install and log in to the Google Cloud CLI.</mark> I never need your card details or passwords.

## 8. Test plan
🟥 **NEW · UPDATE 5** · 24 Dec 2026, 20:25 IST · Stage 4

- **API tests** (pytest) run against the local Firebase, not fake objects, because locking depends on real transactions.
- **Web tests** (Vitest) cover the form, languages, number format and speech errors.
- **Browser tests** (Playwright) cover the main path: admin creates account and user → user adds → admin edits → admin locks → edit refused.

| What is tested | Covers | How | Step |
|---|---|---|---|
| No token, deactivated user, wrong role | AC1, E12 | API | 1.3, 2.1 |
| Every text exists in 3 languages; settings are kept | AC6 | Web | 1.4 |
| Empty screens; no assigned account | E3, E4 | Web | 1.5, 2.2 |
| Account rename, deactivate, history kept | AC1, E13 | API | 1.5, 2.3 |
| User creation failure and taken username | AC2, E28 | API | 2.1 |
| Assigned accounts only; user removed from account | AC2, E11 | API | 2.1, 3.1 |
| Amounts: empty, 0, −5, 10.555, limit, limit + 0.01 | AC3, E1, E2 | API, web | 2.2 |
| Dates: 23:59 and 00:01 India time, month end, tomorrow | E5, E6 | API | 2.2 |
| Same entry ID sent twice at the same moment | E7 | API | 2.2 |
| Note empty, 500, 501 characters, with HTML | E18 | API, web | 2.2 |
| Network failure keeps the form, then retry saves once | E21 | Browser | 2.2 |
| User asks for another user's entry, list or totals | AC7, E14 | API | 2.3 |
| Balance switch on, off, user removed; negative balance warning | AC12, E19, E22 | API | 2.3 |
| Edit by owner, admin, other user; old version refused; history saved | AC10, E10 | API | 3.1 |
| Add, edit, delete or move into and out of a locked period | AC11, E8 | API | 3.2 |
| Lock and edit at the same moment, repeated 50 times | E9 | API | 3.2 |
| Future lock date, earlier lock date, opening balance after lock | AC13, E23, E24, E25 | API | 3.2 |
| Entry saved between opening and confirming the lock (🟨 UPDATE 6) | E29 | API | 3.2 |
| Every filter combination; 5,000 entries; paging | AC8, E20 | API | 4.1 |
| Dashboard equals a hand-checked data set | AC9 | API | 4.2 |
| Microphone refused, unsupported browser, wrong text corrected | AC4, E15, E16 | Web, real phone | 5.1 |
| Speaker button, script matching, service failure and timeout | AC5, E17, E26, E27 | API, web, real phone | 5.2 |

## 9. Rollout and rollback
🟥 **NEW · UPDATE 5** · 24 Dec 2026, 20:25 IST · Stage 4

**Order for the first release:** ~~Firebase project and budget alert → Firestore in Mumbai → rules and indexes → wait until indexes are ready~~ <mark>sample data removed → rules and indexes confirmed ready</mark> → Cloud Run → first admin → full check on a phone.

<mark>The Firebase project comes in 1.2, Firestore in Mumbai with rules and indexes in 4.1, and the budget alert in 5.2.</mark>

🟨 **CHANGED · UPDATE 6** · 24 Dec 2026, 20:27 IST · because of your answer to Q8 and gap G1

**Undo:** Cloud Run keeps older versions, so we can switch back to the previous one. Daily Firestore backups are turned on before real entries are added. A test account is used for the live lock check, because a lock cannot be undone.

**Secrets:** no key files in the project. Cloud Run uses its own Google identity.

## 10. Dry run
🟨 **NEW · UPDATE 6** · 24 Dec 2026, 20:27 IST · Stage 5

There is no code yet, so "checked" means checked on this machine or in the official documents.

| Slice | What happens | What could fail | Status |
|---|---|---|---|
| S1 | Projects, login and accounts exist locally; only the speech page is online | Firebase's Python library may not support Python 3.14; fallback is 3.12, already installed | Assumption, proved in 1.1 |
| S1 | Local Firebase runs on Java | Java 21 and 25 are both installed | Installed: checked. Runs: proved in 1.1 |
| S1 | Gujarati speech on Android and iPhone | May fail on one or both; then D3 changes to Google Cloud and I update step 5.1 with you | Assumption, proved in 1.2 |
| S2 | Users add entries; Firestore adds up totals | Local Firebase may behave differently from the real one when adding up | Assumption, proved in 2.3 and 4.1 |
| S3 | Entries become permanent after a lock | A save and a lock at the same moment | Design relies on Firestore transactions; proved by the 50-times test |
| S4 | Filters and dashboard | Missing index fails only on the real project (G1) | Plan changed |
| S5 | Voice in and out | Billing not on, or service failure (E27) | Google Cloud Gujarati voices: checked in documents |
| S6 | App is live | Slow first visit after a quiet time | Accepted in D5 |

**Gaps found and fixed**

| ID | Gap | Fix |
|---|---|---|
| G1 | Local Firebase does not catch missing indexes, so a filter could work here and fail live | Step 4.1 runs every filter on the real project |
| G2 | An entry could arrive while admin is reading the permanent lock screen | E29, step 3.2 |
| G3 | Admin could remove a user in the middle of that user's save | Access is checked inside the save transaction, step 2.2 |
| G4 | Firebase may let a stranger create a login using the app's public key | FastAPI refuses any login without an active record in `users`; public sign-up is also turned off. Tested in 1.3 |
| G5 | Firebase project was planned for S5, but the iPhone test needs it earlier | Moved to 1.2 |

**Edge case check:** E1 to E29 each have a step and a test in section 8.

**Riskiest points:** Gujarati speech on iPhone (1.2), and locking (3.2).

## 11. Open questions
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 19:30 IST · Stage 1

🟩 **REMOVED · UPDATE 2** · 24 Dec 2026, 19:31 IST · Q1 to Q4 answered, moved to section 12

🟧 **REMOVED · UPDATE 3** · 24 Dec 2026, 20:19 IST · A1 to A8 answered, moved to section 12

🟧 **NEW · UPDATE 3** · 24 Dec 2026, 20:19 IST · Q5 because of your edit to AC9; Q6 and Q7 for Stage 2

🟪 **REMOVED · UPDATE 4** · 24 Dec 2026, 20:21 IST · Q5 to Q7 answered, moved to section 12.

🟥 **NEW · UPDATE 5** · 24 Dec 2026, 20:25 IST · Q8 and Q9 for Stage 4

🟨 **REMOVED · UPDATE 6** · 24 Dec 2026, 20:27 IST · Q8 and Q9 answered, moved to section 12. No open questions

## 12. Decisions log

| ID | Decision | Why |
|---|---|---|
| — | FastAPI backend and Firebase | Your requirement |
| — | Money stored as whole paise | Avoids rounding errors |
| — | All permission and lock checks run in FastAPI | The screen can be bypassed |
| Q1 | One web app for phone and computer, installable on the phone | One codebase, no app store |
| Q2 | Admin locks one account up to a date | Old-dated entries cannot change a settled balance |
| Q3 | A user sees only their own entries and own totals | Keeps other people's entries private |
| Q4 | A speaker button on each entry reads type, amount and note | Speaks only when asked |
| A1 | One business with one admin | Confirmed by you; keeps data and permissions simple |
| A2 | Rupees and India time only | Confirmed by you |
| A3 | Delete follows the same rules as edit; deleted entries are hidden but kept in history | Mistakes can be removed without losing the record |
| A4 | Balance may go negative; a warning goes only to people allowed to see that balance | Entry is never blocked, and the balance stays private |
| A5 | Accounts can have an opening balance | Confirmed by you |
| A6 | Notes are saved as text only and not translated | Confirmed by you |
| A7 | A lock is permanent. Mistakes are fixed by a new correcting entry after the locked date | Settled history can be trusted |
| A8 | Internet is needed to add entries | Confirmed by you; avoids sync conflicts |
| Q5 | Balance permission is one switch per user per account, off at first, and shows only the balance number | Other people's entries stay private |
| Q6 | Build order S1 to S6 as listed | Cash record is correct before voice is added |
| Q7 | No Firebase project yet; start on the local copy | Nothing to pay or set up at the start |
| — | Totals are added up by Firestore, not stored | Simplest, and cannot disagree with entries (🟪 UPDATE 4) |
| D1 | React, TypeScript, Vite, Tailwind | Voice, animation and instant language switching need it |
| D2 | ~~Username and password made by admin; admin uses a real email~~ <mark>Users: username and 6-digit PIN. Admin: username and password from env (🟩 UPDATE 8)</mark> | Your request; staff need no email |
| D3 | Browser speech to text, tested on real phones in step 1.2; Google Cloud if Gujarati fails | Free if it works, and we learn early |
| D4 | Google Cloud voices for reading aloud | Gujarati works on every device |
| D5 | One Cloud Run service in Mumbai | One deploy, one address |
| D6 | Dashboard with numbers and a 14-day chart | Shows unusual days quickly |
| R1 | A note is read by a voice matching its script | A Hindi voice cannot be relied on for Gujarati letters |
| Q8 | Android and iPhone; speech test page goes online in step 1.2 | iPhone microphone needs a secure address (🟨 UPDATE 6) |
| Q9 | Local git, one commit per approved step, nothing pushed | Easy to undo a step (🟨 UPDATE 6) |

🟥 **NEW · UPDATE 5** · 24 Dec 2026, 20:25 IST · D1 to D6 and R1 added

🟩 **NEW · UPDATE 2** · 24 Dec 2026, 19:31 IST · Q1 to Q4 added

🟧 **NEW · UPDATE 3** · 24 Dec 2026, 20:19 IST · A1 to A8 added

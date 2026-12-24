# Put CenturyCash online without a card
Status: Stage 6 (Build): live | Last updated: 24 Dec 2026, 22:54 IST | Latest round: 🟪 UPDATE 10 | Open items: phone check (3.3, 7.1), then 9.3

Read now: the ⚠️ box.

| Round | When | Why | What changed |
|---|---|---|---|
| 🟦 UPDATE 1 | 24 Dec 2026, 21:41 IST | Stage 1, first draft | Sections 1 to 4, Q1 to Q4 |
| 🟩 UPDATE 2 | 24 Dec 2026, 21:49 IST | You chose option B: Netlify for everything | Section 1 (new host), scope, AC3, AC7, AC8, E1, E2, E4, E6, E14, Q2 closed, Q4 changed, Q5 new |
| 🟧 UPDATE 3 | 24 Dec 2026, 21:50 IST | You accepted the recommendations; Stage 2 | Section 5 (breakdown), Q1, Q3 to Q5 closed, Q6 and Q7 new, section 12 |
| 🟪 UPDATE 4 | 24 Dec 2026, 21:52 IST | Your answers to Q6 and Q7; Stage 3 | Section 6 (D1 to D3), E15 to E17, section 12 |
| 🟥 UPDATE 5 | 24 Dec 2026, 21:55 IST | Your answers to D1 to D3; Stage 4 | Sections 7, 8, 9; E11 and E14 closed; section 12 |
| 🟨 UPDATE 6 | 24 Dec 2026, 21:58 IST | You agreed to the steps; Stage 5 dry run | Section 10 (G1 to G9); steps 1.2, 3.1, 3.2, 3.3, 5.1, 5.2, 8.1, 8.2 |
| 🟦 UPDATE 7 | 24 Dec 2026, 22:08 IST | You approved the plan and asked for all steps | Section 7: results, new order for part 3 |
| 🟩 UPDATE 8 | 24 Dec 2026, 22:23 IST | You approved the database move | Section 7: step 3.1 done, 3.2 started |
| 🟧 UPDATE 9 | 24 Dec 2026, 22:44 IST | You logged in to Netlify | Section 7: 3.2 done, preview online, speed measured |
| 🟪 UPDATE 10 | 24 Dec 2026, 22:54 IST | You asked to publish | Section 7: live release |

> ## ⚠️ NEEDS YOUR ATTENTION (1 open)
> | ID | What I need | Where | My recommendation |
> |---|---|---|---|
> | 3.3, 7.1 🔶 | Try login, speed and voices on real phones | 🟧 UPDATE 9 note, section 7 | Do this next |

## 1. Background
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 21:41 IST · Stage 1

`docs/deploy.md` puts everything on Google Cloud, which needs the Blaze plan and a card. You want no card.

| Part | Today's plan | Without a card |
|---|---|---|
| Login | Firebase Authentication | Stays |
| Data | Firestore in Mumbai (already created, marked free tier) | Stays |
| App (FastAPI and web pages, one `Dockerfile`) | Cloud Run | ~~Needs a new host~~ <mark>Netlify. The Python API is rewritten in TypeScript, because Netlify cannot run it</mark> |
| Read aloud (`api/app/speech.py`) | Google Text-to-Speech | **Needs a replacement, or is dropped** |
| Daily backup | Firestore managed backups | **Needs a replacement** |
| Admin password | Secret Manager | ~~A setting on the new host~~ <mark>Only in `.env` on your computer (D1)</mark> |
| Google access for the app | Automatic on Cloud Run | **Needs a key file** (a secret file that lets a program act as your app) |

~~**Likely host: Render.**~~ <mark>**Render is no longer used** (its server sleeps). These notes stay for reference.</mark> From its documents, read today:
- Free server: 512 MB memory, 0.1 CPU, 750 hours a month, 5 GB of traffic a month.
- It sleeps after 15 minutes without visitors. Waking takes about 1 minute.
- Over a limit with no card, it pauses the app until next month. It does not charge.
- Render says not to use free servers for production apps. This is advice, not a ban.
- Nearest region is Singapore. There is none in India.
- Render says no card is needed to start. We confirm this at sign-up, before changing code.

Vercel's free plan is ruled out: its terms allow only personal, non-commercial use, and this is a business app.

🟩 **NEW · UPDATE 2** · 24 Dec 2026, 21:49 IST · because you chose option B, Netlify

**Host: Netlify, free plan.** From its documents, read today:
- 300 credits a month. They reset monthly. The free plan cannot buy more.
- Each live release costs 15 credits, so at most 20 a month before any other use. Preview releases are free.
- 1 GB of traffic costs 20 credits, 10,000 requests cost 2, and an hour of running code costs 10.
- When credits run out, the site shows "Site not available" until the next month.
- I found no ban on business use in its agreement or use policy. It may remove a free site at any time, without notice.
- No page says whether a card is needed. We confirm at sign-up, before changing code.
- **Free code runs in Ohio, USA.** Choosing another region needs a paid plan. Your database is in Mumbai (see Q5).

**Size of the rewrite:** about 990 lines of Python, plus about 700 lines of tests. The web pages stay almost the same, because the API keeps the same addresses and answers. Most existing Python tests call the API like a browser does, so we can point them at the new API to prove it behaves the same.

Sources: [Netlify pricing](https://www.netlify.com/pricing/) · [How credits work](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/) · [Functions settings](https://docs.netlify.com/build/functions/configuration/) · [Netlify agreement](https://www.netlify.com/pdf/self-serve-subscription-agreement.pdf)

Sources: [Render free limits](https://render.com/docs/free) · [Render pricing](https://render.com/pricing) · [Render regions](https://render.com/docs/regions) · [Render on cards](https://render.com/articles/platforms-with-a-real-free-tier-for-developers-in-2026) · [Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines) · [Firebase plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)

## 2. Problem, goal and scope
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 21:41 IST · Stage 1

**Problem in one sentence:** the app must be usable on phones over the internet without giving any company a card.

**Users:** the same admin and users as today.

**In scope:** ~~a free host, Google access from that host, read aloud, backups, a clear message while the server wakes, new deploy instructions.~~ <mark>the API in TypeScript on Netlify, Google access from Netlify, read aloud, backups, new deploy instructions.</mark>

**Out of scope:** new features, moving data out of Firebase, a custom domain.

## 3. Baseline and acceptance criteria
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 21:41 IST · Stage 1

**Baseline:** the app runs only on your computer. The Google services needed for Cloud Run refuse to turn on without billing.

| ID | Done when |
|---|---|
| AC1 | The app opens on a phone over HTTPS, and no card was entered anywhere |
| AC2 | Admin and users can log in, add, edit and lock entries, against the real Firestore |
| AC3 | ~~While the server wakes, the person sees a "starting" message, not an error~~ <mark>A save finishes within 2 seconds on a normal phone connection, once the app is in use (depends on Q5)</mark> |
| AC4 | Read aloud works where the phone has the voice, and says so clearly where it does not (depends on Q3) |
| AC5 | Admin can make a backup copy, and we have restored one successfully as a test |
| AC6 | The Google key is not in git, the Docker image or the browser, and has only the access the app needs |
| AC7 | ~~Existing tests still pass~~ <mark>The existing API behaviour tests pass against the new API; screen and whole-app tests pass</mark> |
| AC8 | <mark>The Python API, its Docker file and Cloud Run steps are removed only after the new API passes AC7</mark> |

🟩 **CHANGED · UPDATE 2** · 24 Dec 2026, 21:49 IST · because you chose option B, Netlify · AC3, AC7, AC8

## 4. Requirements, edge cases, failure cases
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 21:41 IST · Stage 1

- **Security:** never commit the key file. `.gitignore` covers only names containing `service-account`.
- **Daily data limits:** Firestore's free plan gives 50,000 reads and 20,000 writes a day. We estimate reads per dashboard view in Stage 3.
- **Going back:** moving to Blaze and Cloud Run later must stay possible, with the same data.

| ID | Case | Expected behaviour |
|---|---|---|
| E1 | ~~First visit after idle time~~ <mark>First request after idle time</mark> | ~~Page opens after about 1 minute~~ <mark>Page opens at once; the first data may take a few seconds longer</mark> |
| E2 | ~~App already open on the phone, but the server slept~~ <mark>API code is starting while the app is already open</mark> | ~~"Starting" message, then it continues. Today the app gives up after 20 seconds (`web/src/api.ts`)~~ <mark>Loading sign as today; it must finish inside the app's 20 second limit (`web/src/api.ts`)</mark> |
| E3 | ~~Save is tapped while the server wakes, then retried~~ <mark>Save times out, then is retried</mark> | One entry only (already handled by the first plan's E7) |
| E4 | ~~Server restarts in the middle of a request~~ <mark>Request fails halfway</mark> | Clear error, form keeps its values, retry is safe |
| E5 | Daily Firestore limit reached | Clear "limit reached, try later" message. Today there is no specific handling for this |
| E6 | ~~Render's monthly limit reached~~ <mark>Netlify's monthly credits run out</mark> | App is offline until next month; data is safe in Firestore |
| E7 | Phone has no Gujarati or Hindi voice | Clear message; text stays visible |
| E8 | Note is Gujarati but the voice language is Hindi | Gujarati voice reads the note, as today |
| E9 | Key ~~file~~ missing, wrong or cancelled | ~~App refuses to start~~ <mark>Every request fails with a clear error</mark>, with the reason in the host's log |
| E10 | Key file leaks | We can cancel it and issue a new one in minutes; steps are written down |
| E11 | ~~Someone who is not admin asks for a backup~~ | ~~Refused~~ <mark>Not possible: backup is not on the internet (D3)</mark> |
| E12 | Backup taken while someone is saving | Backup is consistent: an entry is either fully in it or not in it |
| E13 | Backup of thousands of entries | Completes, and does not use up the day's free reads |
| E14 | <mark>Two copies of the API start together and both set up the admin login</mark> | ~~One admin login, with the right password. Today the setup runs once, when the server starts~~ <mark>Not possible: the API no longer sets up the admin (D1)</mark> |

🟩 **CHANGED · UPDATE 2** · 24 Dec 2026, 21:49 IST · because you chose option B, Netlify · E1 to E4, E6, E9, E14

| ID | Case | Expected behaviour |
|---|---|---|
| E15 | The phone reports its voices late, or starts speaking and then fails | Wait briefly for the voices; on failure show the "no voice" message and reset the button |
| E16 | A backup is restored into a new Firebase project | Entries, accounts and users return, but PINs do not, because Firebase keeps them separately. Admin sets new PINs |
| E17 | An admin or restore command is run against the wrong project | The command shows the project and asks for its name; restore refuses a database that is not empty |

🟪 **NEW · UPDATE 4** · 24 Dec 2026, 21:52 IST · Stage 3

**Checklist items that do not apply:** amounts, dates, double submit, input rules, editing conflicts and inactive records keep their current behaviour and tests. No old records need changing.

## 5. Breakdown
🟧 **NEW · UPDATE 3** · 24 Dec 2026, 21:50 IST · Stage 2

```
No-card CenturyCash
├── P0 Sign-up check    Netlify account without a card                   you
├── P1 Foundation       TypeScript API answers /api/health on this
│                       computer, uses local Firebase, and the existing
│                       tests can be pointed at it                       needs P0
├── P2 Login            token check, admin setup, language settings      needs P1
├── P3 First live try   database in Ohio, limited Google key, preview
│                       release, log in on a phone, measure the speed    needs P2
├── P4 Accounts, users  same rules as today                              needs P2
├── P5 Entries          add, edit, delete, list, history                 needs P4
├── P6 Totals and lock  balances, dashboard, permanent lock              needs P5
├── P7 Read aloud       the phone's own voices, no Google service        needs P5
├── P8 Backup           admin takes a copy; a tested way to restore      needs P5
└── P9 Switch over      start script, whole-app tests, deploy guide,
                        live release, then remove the old Python API     needs P6 to P8
```

**Build order:** P0 to P9, top to bottom.

- **P3 comes early on purpose.** Card, key, region and speed are the biggest unknowns. We learn about them before rewriting most of the API.
- **P1 brings the tests first.** Each later part is done when the existing tests for it pass on the new API.
- **P6 carries the most risk:** a lock can never be undone, so it gets its own part.
- P7 is small and does not touch the API rewrite. It could move earlier.

## 6. Design decisions
🟪 **NEW · UPDATE 4** · 24 Dec 2026, 21:52 IST · Stage 3

**How a request will flow**

```
Phone ── page ──────────► Netlify (built web pages)
  │
  ├── username + PIN ───► Firebase login ──► token (proof of who you are)
  │
  └── /api/... + token ─► one Netlify function (TypeScript, Ohio)
                             checks token, access and lock
                                   │ limited Google key
                                   ▼
                             Firestore (Ohio)
```

**Already decided, because each has one sensible answer**

| Topic | Choice |
|---|---|
| API shape | One function handles all of `/api/*`. Same addresses, answers and error codes, so the web pages keep working |
| Data shape | Same Firestore collections, fields and indexes. The database rules stay closed to browsers |
| Libraries | Hono (matches addresses to code), Zod (checks input), firebase-admin (official Firebase library). They replace FastAPI, Pydantic and the Python Firebase library |
| Running on your computer | `./start.sh` as today, with a small Node server in place of Python. No Netlify tool needed for daily work |
| Google key | Its own identity with two roles only: `datastore.user` (data) and `firebaseauth.admin` (logins). Stored as a secret Netlify setting |
| Daily limit (E5) | New `DAILY_LIMIT` error, worded in 3 languages |
| Read aloud | The browser's built-in speech. The rule that picks a language from the note's letters (E8) moves from `speech.py` to the web app. Part of the text may be handled online by the phone's voice maker |
| Releases | From your computer. Preview first (free), then live (15 credits) |

**Daily limits are fine for 10 people.** With 5 accounts, one dashboard view needs about 80 database reads, so 50,000 reads allow about 600 views a day.

---

**D1 — ANSWERED: how is the admin login set?**
Today the API reads `ADMIN_USERNAME` and `ADMIN_PASSWORD` each time it starts. You asked for that. On Netlify, copies of the API start many times a day.

- **A: a command on your computer (recommended).** It reads the same two values from your `.env` file. You run it once, and again to change the password.
  - The admin password is never stored on Netlify. API starts are faster. Two copies can never collide, so E14 disappears.
  - You need this computer to change the admin password.
- **B: check at every API start, as today.** You change the password in Netlify's settings. The password is stored there, each start is slower, and E14 needs extra code.

**Your answer:** A.
🟥 **CHANGED · UPDATE 5** · 24 Dec 2026, 21:55 IST · your answer

**D2 — ANSWERED: what happens to the existing API tests?**
There are 43 test functions in Python. They check access, locks, totals and double saves.

- **A: keep them in Python and point them at the new API (recommended).** The same tests judge the old and new API, so a mistake in the rewrite shows up. Python stays on your computer for tests only.
- **B: rewrite them in TypeScript too.** One language in the project, but a mistake could be copied into both the code and its test. We could do this later.

In both options, the speech tests move to the web app, because the feature moves there.

**Your answer:** A.
🟥 **CHANGED · UPDATE 5** · 24 Dec 2026, 21:55 IST · your answer

**D3 — ANSWERED: how are backups made?**

- **A: a command on your computer (recommended).** It uses your Google login and saves one dated file. A second command restores it.
  - Nothing new is open to the internet, so E11 disappears. All data is read as of one moment (E12). It costs one read per saved record (E13).
  - You must remember to run it. I suggest weekly, and before every release. The file holds all cash records, so keep it private.
- **B: a "Download backup" button for admin.** Works from a phone, but adds an API address that returns everything. It also hits Netlify's limits of 6 MB and 60 seconds as data grows.

Automatic backups would need somewhere free to store the files, so I left them out of the trial.

**Your answer:** A.
🟥 **CHANGED · UPDATE 5** · 24 Dec 2026, 21:55 IST · your answer

## 7. Steps
🟥 **NEW · UPDATE 5** · 24 Dec 2026, 21:55 IST · Stage 4

Reviewed by you. Steps marked 🔶 need you.

New code goes in `web/server/` (API) and `web/scripts/` (commands), inside the existing web project, so there is one install. The old `api/app/` stays untouched until step 9.3.

| Step | What | Main files | Done when |
|---|---|---|---|
| 0.1 | Netlify account | – | ✅ Done by you |
| 1.1 ✅ | New API skeleton: health, error codes, Firebase connection | `web/server/{app,errors,firebase,dev}.ts`, `web/package.json` | `/api/health` answers from Node |
| 1.2 ✅ | Tests can target either API<mark>. Test helpers get their own database connection and create the admin directly (G6)</mark> | `api/tests/conftest.py`, test files that import `app` | All tests still pass on the old API; health test passes on the new one |
| 2.1 ✅ | Input rules and India dates | `web/server/fields.ts` | Unit tests pass (E5 of the first plan, India clock) |
| 2.2 ✅ | Token check, config, `/me`, language settings | `web/server/auth.ts` | Login and settings tests pass |
| 2.3 ✅ | Admin login command (D1) | `web/scripts/set-admin.ts` | Admin login test passes; E17 |
| 3.1 ✅ | Recreate the database in Ohio, then put rules and indexes on it<mark>. Also register a web app to get the public web key (G1)</mark> | `firebase.json` commands | You confirm the deletion; the database is checked as empty just before |
| 3.2 ✅ | Limited Google key, stored as a Netlify secret<mark>. First turn on Google's IAM service (G2). Do not use the broad key account Firebase made (G3)</mark> | none in git | Key has two roles only; `.gitignore` covers it |
| 3.3 🔶 | Preview release<mark>, with a temporary admin-only speed check that imitates a save (G4)</mark> | `netlify.toml`, `web/netlify/functions/api.ts` | You log in from your phone; start-up and request times written here |
| 4.1 ✅ | Accounts: list, create, change | `web/server/accounts.ts` | Account tests pass |
| 4.2 ✅ | Users: list, create, change, new PIN | `web/server/users.ts` | User tests pass |
| 5.1 ✅ | Entries: add, edit, delete, history<mark>. Times are sent in the same format as today (G5). Remove the speed check</mark> | `web/server/entries.ts` | Entry tests pass |
| 5.2 ✅ | Entry list and filters, paged<mark>. Move the live index check to TypeScript (G7)</mark> | `web/server/entries.ts` | List tests pass, including 5,000 entries |
| 6.1 ✅ | Totals and balances | `web/server/totals.ts` | Totals and permission tests pass |
| 6.2 ✅ | Dashboard | `web/server/dashboard.ts` | Dashboard tests pass |
| 6.3 ✅ | Permanent lock | `web/server/accounts.ts` | All lock tests pass, 20 times in a row |
| 6.4 ✅ | Daily limit message (E5) | `web/server/errors.ts`, `web/src/i18n/*` | New test passes in 3 languages |
| 7.1 🔶 | Read aloud with the phone's voice | `SpeakButton.tsx`, `VoiceTest.tsx`, `voice.test.tsx` | Tests pass; you try 3 languages on real phones |
| 8.1 ✅ | Backup command<mark>. Includes locks and change history; leaves out the admin password hash (G8)</mark> | `web/scripts/backup.ts`, `.gitignore` | File holds every record (E12, E13) |
| 8.2 ✅ | Restore command<mark>. Then run the admin command</mark> | `web/scripts/restore.ts` | Restored copy gives the same totals (E16, E17) |
| 9.1 ✅ | Use the new API everywhere on this computer | `start.sh`, `playwright.config.ts`, `README.md` | Whole-app browser tests pass |
| 9.2 🔶 | Live release and phone check | `docs/deploy.md` rewritten | AC1 to AC6 checked on the live site |
| 9.3 | Remove the old API | `api/app/`, `api/scripts/`, `Dockerfile` deleted; tests moved to `tests/api/` | All tests pass without it (AC8) |

🟨 **CHANGED · UPDATE 6** · 24 Dec 2026, 21:58 IST · dry run gaps G1 to G8

Step 3.1 is a one-way step: a deleted database cannot be brought back. Your approval of this plan does not count as approval for it; I will ask again.

**Build results**
🟦 **NEW · UPDATE 7** · 24 Dec 2026, 22:08 IST · you asked for all steps

- **Order changed:** you asked for all steps at once, so the API was finished before part 3. Speed from India is still not measured. The temporary speed check (G4) was not needed, because real saves can be timed.
- **3.1 partly done:** the web app is registered (G1). **3.2 partly done:** IAM is on, and it needed no billing (G2). No key exists yet.
- **7.1 built,** but not tried on real phones.
- **9.2 and 9.3 wait** for the live check. The old Python API is still in place.

| Check | Result |
|---|---|
| Existing API tests on the new API | 45 passed, 3 skipped (rewritten in TypeScript) |
| The same tests on the old API | 52 passed, with its 4 speech tests |
| New TypeScript API and backup tests | 15 passed |
| Lock tests, 20 full runs | 20 of 20 passed |
| Screen and speech tests | 38 passed |
| Whole app in Chrome | 3 of 3 passed |
| The Netlify bundle, run on this computer | Login and dashboard answer; no key or password inside |

🟩 **NEW · UPDATE 8** · 24 Dec 2026, 22:23 IST · you approved the database move

- **3.1 done:** Mumbai database checked as empty, then deleted. New one in Ohio (`us-east5`), free tier, closed rules published, all 12 indexes ready.
- **3.2 started:** API account made with its two roles. The key waits for the Netlify login.
- **Live admin login set** and tested. Public sign-up and direct database reads are refused.

🟧 **NEW · UPDATE 9** · 24 Dec 2026, 22:44 IST · you logged in to Netlify

- **3.2 done:** Free plan, no payment method. Key stored as a hidden secret; no copy on this computer.
- **Preview online:** https://6b2d5268cd86537bd1d6c530--centurycash.netlify.app
- **Speed, measured from this computer:** 10 saves, middle one 0.56 seconds, slowest 1.3 (AC3 asks for under 2). First request after a pause about 3 seconds. Dashboard 0.5 to 0.8.
- **Found only online:** Netlify turns off a Node feature that a Google library's helper (`jose`) needed. Fixed by pinning an older version of that helper in `web/package.json` ("overrides").
- **First live backup** made: 22 records. All test suites passed again after the fix.
- **Left in the live data:** an account named "Test", with 10 deleted entries.

🟪 **NEW · UPDATE 10** · 24 Dec 2026, 22:54 IST · you asked to publish

- **9.2 released:** https://centurycash.netlify.app. The phone check is still open.
- **9.3 waits** for that check: the old Python API is still in `api/app/`.

## 8. Test plan
🟥 **NEW · UPDATE 5** · 24 Dec 2026, 21:55 IST · Stage 4

- **Old tests, new API:** `conftest.py` starts the new API as a real server and calls it over HTTP, with the local Firebase.
- **Three tests must move to TypeScript:** India clock, half-made user, and new PIN. They change the inside of the running Python app, which is impossible from outside a separate server.
- **Speech tests** move to the web app.

| Edge case | Test |
|---|---|
| E1, E2 first request is slow | Step 3.3: measure the first request after 30 idle minutes; must be under 20 seconds |
| E3 save retried | Existing: `test_same_form_twice_saves_once` |
| E4 request fails halfway | Existing: `test_failed_creation_leaves_no_half_user` (moved), plus browser check: go offline during a save |
| E5 daily limit | New: make the database call fail with the "limit" error |
| E6 credits run out | Cannot be tested. Check credit use in Netlify weekly |
| E7, E15 missing, late or failing voice | New web tests with a pretend voice list; real phones in 7.1 |
| E8 Gujarati note, Hindi voice | `test_note_uses_its_own_script`, moved to the web tests |
| E9 bad key | New: start with a missing and a broken key; clear error, and no key text in the log |
| E10 key leaks | Practise once in 3.2: make a second key, switch, cancel the first |
| E11, E14 | Not needed: no longer possible |
| E12 backup during saves | New: save entries while a backup runs; every entry in it is complete |
| E13 large backup | New: back up the 5,000 entry data set |
| E16 restore to an empty project | New: restore locally, compare totals, then set a new PIN and log in |
| E17 wrong project | New: wrong name typed, and database not empty; both refused |

| Done when | Checked by |
|---|---|
| AC1, AC2 | Phone check in 9.2 |
| AC3 | 10 saves timed on a phone in 9.2 |
| AC4 | 7.1 |
| AC5 | 8.2, then one backup of the live data |
| AC6 | Search git, the built pages and the function bundle for the key |
| AC7, AC8 | Full test run in 9.1 and again in 9.3 |

## 9. Rollout and rollback
🟥 **NEW · UPDATE 5** · 24 Dec 2026, 21:55 IST · Stage 4

**Order:** database and indexes, <mark>web key,</mark> <mark>Google</mark> key, admin login, preview release, live release.

| If this goes wrong | Undo |
|---|---|
| Bad release | Publish the previous release again in Netlify; it is free and takes a minute |
| Leaked key | Create a new key, put it in Netlify, release, cancel the old key |
| Speed is poor in 3.3 | Stop and discuss, before the larger part of the rewrite |
| Lost or damaged data | Restore the last backup; anything newer is lost |
| You outgrow the free plan | The data stays in Firestore. The TypeScript API can also run on Cloud Run |

**Caution:** previews use the same live database, because the free plan has one. Only an account named "Test" is used until 9.2. Locks on it cannot be undone.

## 10. Dry run
🟨 **NEW · UPDATE 6** · 24 Dec 2026, 21:58 IST · Stage 5

**Gaps found and fixed in section 7**

| ID | Gap | Fix |
|---|---|---|
| G1 | The live project has no web app, so there is no web key and login cannot work | Register one in 3.1 |
| G2 | Google's IAM service, needed to make the limited key, is not in the list of enabled services | Turn it on in 3.2 |
| G3 | Firebase already made an account with broad access (`firebase-adminsdk`) | Leave it without a key; make our own limited one |
| G4 | Step 3.3 was meant to judge speed, but saving is only built in 5.1 | Temporary speed check in 3.3, removed in 5.1 |
| G5 | The Node library sends times in a different form, which would break the "Changes" list | Convert to the present form; add a test |
| G6 | Most test files import small helpers from the old API, and every test sets up the admin | Give the tests their own helpers in 1.2 |
| G7 | `check_live_queries.py` uses the old API and would vanish in 9.3 | Use it in 3.1, move it in 5.2 |
| G8 | A simple copy of the data would miss locks and history, which sit under other records, and would include the admin password hash | Handle both in 8.1 |
| G9 | In the 3.3 preview, the home page shows an error, because accounts are not built yet | Expected; use the Settings page for the phone check |

**Walk through the parts**

| Part | What changes for the running system | What could fail | Basis |
|---|---|---|---|
| P1, P2 | Nothing; new code sits beside the old | Node runs our TypeScript directly: tried on this computer, works | Checked |
| P3 | Live database moves; first preview is online | Card or region surprise, slow requests | Live settings checked: database empty, email login on, public sign-up off, closed rules published. Speed is an assumption |
| P4, P5 | Nothing live | Small differences in input checks between the two languages | Old tests catch the known cases |
| P6 | Nothing live | A save and a lock at the same moment | Existing race test runs on the new API. The local database may behave slightly differently from the live one: assumption |
| P7 | Speaker button changes | Missing Gujarati voices | Assumption until phones are tried |
| P8 | New files on this computer | A private backup committed to git | `.gitignore` entry is in 8.1 |
| P9 | Live site opens; old API removed | Something still needs the old API | 9.3 comes last and git keeps the old code |

**Edge cases:** E1 to E10, E12, E13 and E15 to E17 each have a step and a test or manual check in section 8. E6 cannot be tested. E11 and E14 are no longer possible.

**Still assumptions:** Netlify needs no card at release time; speed from India; the IAM service turns on without billing; phone voices. The first three are settled in P3, before most of the work.

## 11. Open questions
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 21:41 IST · Stage 1

**Q1 — ANSWERED: is this for real money records from day one, or a trial first? About how many people will use it?**
I recommend a trial. Free hosting has no uptime promise, and backups will not be automatic unless we build that. For real records, Blaze is the safer choice.

**Your answer:** Trial first. (People count moved to Q7.)
🟧 **CHANGED · UPDATE 3** · 24 Dec 2026, 21:50 IST · you accepted the recommendations

**Q2 — CLOSED: is a wait of about 1 minute OK when nobody has used the app for 15 minutes?**
I recommend yes for a trial. If not, Stage 3 will look at ways to keep the server awake.

**Your answer:** No longer needed.
🟩 **CHANGED · UPDATE 2** · 24 Dec 2026, 21:49 IST · because you chose option B, Netlify, which has no 1 minute wait

**Q3 — ANSWERED: can read aloud depend on the voices installed on each phone?**
This is free, but some phones may have no Gujarati voice, and the sound will differ between phones. Google's voices need billing. I recommend yes, with a clear message when a voice is missing. The other choice is to remove the speaker button.

**Your answer:** Yes, with a clear message when a voice is missing.
🟧 **CHANGED · UPDATE 3** · 24 Dec 2026, 21:50 IST · you accepted the recommendations

**Q4 — ANSWERED: are you OK with ~~(a) your code in a private GitHub repo, and (b) a Google key file stored on Render~~ <mark>a Google key stored on Netlify</mark>?**
🟩 **CHANGED · UPDATE 2** · 24 Dec 2026, 21:49 IST · because you chose option B, Netlify. GitHub is not needed; we can release from your computer

The key can read and change all app data and logins, so anyone who gets into your Netlify account could too. I recommend yes, with limited access and two-step login on Netlify and Google.

**Your answer:** Yes, with limited access and two-step login.
🟧 **CHANGED · UPDATE 3** · 24 Dec 2026, 21:50 IST · you accepted the recommendations

**Q5 — ANSWERED: can the data live in the USA (Ohio) instead of Mumbai?**
🟩 **NEW · UPDATE 2** · 24 Dec 2026, 21:49 IST · because you chose option B, Netlify, whose free code runs only in Ohio

One save needs about 6 trips between the API and the database. Ohio to Mumbai is about 0.2 seconds a trip, so a save would take well over 1 second. With both in Ohio, a save should take about half a second in total. These are estimates; we would measure them.

- A: delete the Mumbai database and create it again in Ohio. It is empty today, so nothing is lost. After real entries exist, moving is hard.
- B: keep Mumbai. Data stays in India, but every save, list and dashboard is slower.

I recommend A, unless you, your accountant or a customer needs the data kept in India.

**Your answer:** A: create the database in Ohio.
🟧 **CHANGED · UPDATE 3** · 24 Dec 2026, 21:50 IST · you accepted the recommendations

**Q6 — ANSWERED: did Netlify's free sign-up ask for a card?**
🟧 **NEW · UPDATE 3** · 24 Dec 2026, 21:50 IST · Stage 2, P0
Sign up at https://app.netlify.com/signup, choose the Free plan, and turn on two-step login. If it demands a card, stop there: this plan needs another host.

**Your answer:** Done. (Read as: signed up, and no card was needed.)
🟪 **CHANGED · UPDATE 4** · 24 Dec 2026, 21:52 IST · your answer

**Q7 — ANSWERED: about how many people will use it?**
🟧 **NEW · UPDATE 3** · 24 Dec 2026, 21:50 IST · moved out of Q1
I assume 10 or fewer. It affects the free daily and monthly limits, and backup size.

**Your answer:** 10 or fewer.
🟪 **CHANGED · UPDATE 4** · 24 Dec 2026, 21:52 IST · your answer

## 12. Decisions log
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 21:41 IST · Stage 1

| ID | Decision | Why |
|---|---|---|
| – | No card, so no Blaze plan | Your choice, 24 Dec 2026 |
| – | Keep Firebase login and Firestore | Both work on the free plan, and the database already exists |
| – | <mark>Netlify for pages and API; the API is rewritten in TypeScript</mark> | <mark>Your choice of option B, 24 Dec 2026: one host and no 1 minute wait</mark> |

🟩 **NEW · UPDATE 2** · 24 Dec 2026, 21:49 IST · because you chose option B, Netlify

| ID | Decision | Why |
|---|---|---|
| Q1 | Trial first, not the only record of real money | Free hosting has no uptime promise |
| Q3 | Read aloud uses the phone's voices | Google's voices need billing |
| Q4 | Limited Google key stored on Netlify | The API needs it to reach Firestore |
| Q5 | Database in Ohio, near the API | Faster saves; the Mumbai one is empty |

🟧 **NEW · UPDATE 3** · 24 Dec 2026, 21:50 IST · you accepted the recommendations

| ID | Decision | Why |
|---|---|---|
| Q6 | Netlify Free account exists, no card | Your answer; P0 is done |
| Q7 | Design for 10 people or fewer | Your answer |
| – | Items in the "Already decided" table in section 6 | One sensible answer each; tell me if you disagree |

🟪 **NEW · UPDATE 4** · 24 Dec 2026, 21:52 IST · your answers and Stage 3

| ID | Decision | Why |
|---|---|---|
| D1 | A command on your computer sets the admin login | Password never reaches Netlify; no start-up collisions. Replaces "read at every start" from the first plan |
| D2 | Existing API tests stay in Python | The same tests judge both versions |
| D3 | A command on your computer makes backups | Nothing new on the internet; you must remember to run it |

🟥 **NEW · UPDATE 5** · 24 Dec 2026, 21:55 IST · your answers

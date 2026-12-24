# Clear all data
Status: Stage 6 (Built and live) | Last updated: 24 Dec 2026, 22:54 IST | Latest round: 🟧 UPDATE 3 | Open items: none

Read now: nothing needs you. Section 7 has the result.

| Round | When | Why | What changed |
|---|---|---|---|
| 🟦 UPDATE 1 | 24 Dec 2026, 22:46 IST | First draft | Everything |
| 🟩 UPDATE 2 | 24 Dec 2026, 22:48 IST | Your answers; design, steps, tests and dry run together, because this is small | Sections 6 to 10, E8, E9 |
| 🟧 UPDATE 3 | 24 Dec 2026, 22:54 IST | You approved | Section 7: result |

## 1. Background
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 22:46 IST · Stage 1

- Admin can deactivate accounts and users, but cannot delete them. A deleted entry stays in the database, marked as deleted, with its history.
- So test data cannot be removed from inside the app today.
- The first plan promises that a locked entry can never be changed or deleted by anyone, including admin (AC11), and that a lock cannot be reopened (AC13). A full delete breaks that promise.

## 2. Problem, goal and scope
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 22:46 IST · Stage 1

**Problem in one sentence:** admin needs to empty the app, for example to remove test data before real use.

**In scope:** a "Clear all data" button in admin Settings, in 3 languages. **Out of scope:** deleting one account or one user, undo inside the app.

## 3. Acceptance criteria
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 22:46 IST · Stage 1

| ID | Done when |
|---|---|
| AC1 | Admin can delete everything chosen in Q1, and the app then looks new |
| AC2 | A user can never do it, even by calling the API directly |
| AC3 | It cannot happen by a single wrong tap |
| AC4 | Admin stays logged in and can start again |

## 4. Edge cases
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 22:46 IST · Stage 1

| ID | Case | Expected behaviour |
|---|---|---|
| E1 | A user saves an entry while data is being cleared | No entry is left behind without its account |
| E2 | It stops halfway (network, 60 second limit, or the free limit of 20,000 deletes a day) | Clear message; running it again finishes the job |
| E3 | Button tapped twice | Same result as once |
| E4 | Nothing to delete | Says it is done |
| E5 | A deleted user is still logged in on a phone | Logged out on the next request; the username can be used again |
| E6 | Entry history and lock records, which sit under other records | Deleted too |
| E7 | Wrong password or word | Nothing is deleted |
| E8 | <mark>Thousands of records</mark> | <mark>Deleted in short rounds, with a progress sign, so no request runs too long</mark> |
| E9 | <mark>A hisab is locked</mark> | <mark>It is deleted too (Q2); the confirm screen says so</mark> |

🟩 **NEW · UPDATE 2** · 24 Dec 2026, 22:48 IST · design, and your answer to Q2

Not needed: money, dates and paging rules do not change.

## 5. Open questions
🟦 **NEW · UPDATE 1** · 24 Dec 2026, 22:46 IST · Stage 1

**Q1 — ANSWERED: what gets deleted?**
- A (recommended): everything: entries, history, locks, accounts, users and their logins. Only the admin stays.
- B: entries, history and locks only. Accounts and users stay.

**Your answer:** A.
🟩 **CHANGED · UPDATE 2** · 24 Dec 2026, 22:48 IST · your answer

**Q2 — ANSWERED: may it delete a locked hisab?**
- A (recommended): no. The button works until the first lock, then refuses. Good for clearing test data, and settled records stay safe even if someone gets the admin password.
- B: yes, always. Then a lock is no longer permanent, because admin can wipe it.

**Your answer:** B: locked records are deleted too.
🟩 **CHANGED · UPDATE 2** · 24 Dec 2026, 22:48 IST · your answer

**Q3 — ANSWERED: how does admin confirm?**
- A (recommended): see how many entries, accounts and users will go, type DELETE, and enter the admin password again. The screen reminds you to make a backup first.
- B: only type DELETE. An unlocked phone left on a table would be enough to wipe everything.

**Your answer:** A.
🟩 **CHANGED · UPDATE 2** · 24 Dec 2026, 22:48 IST · your answer

## 6. Design
🟩 **NEW · UPDATE 2** · 24 Dec 2026, 22:48 IST · design

```
Settings (admin only)
  "Clear all data" ─► confirm screen: 120 entries, 3 accounts, 5 users will go,
                      locked hisab too. Make a backup first.
                      [type DELETE] [admin password] [Delete everything]
                         │ 1. Firebase checks the password again
                         │ 2. ask the API to clear, and repeat until it says "done"
                         ▼
                      API: is it admin? password entered in the last 5 minutes? word right?
                         deletes a part each time: users ► accounts ► entries, history, locks
```

- **The password goes only to Firebase**, as in a normal login. The API checks how fresh the login is.
- **Users and accounts go first.** Every save checks both, so nobody can save an entry while the rest is cleared (E1).
- **Safe to repeat.** If it stops halfway, running it again continues (E2, E3).
- The admin user, its languages and its password stay.
- Your local database and the live one stay separate. The button clears the one the site uses.

## 7. Steps
🟩 **NEW · UPDATE 2** · 24 Dec 2026, 22:48 IST · steps

| Step | What | Files |
|---|---|---|
| 1 | API: count what is there, and clear in rounds | `web/server/clear.ts`, `app.ts`, `auth.ts` |
| 2 | Confirm screen in 3 languages | `web/src/pages/Settings.tsx`, `ClearData.tsx`, `session.tsx`, `i18n/*` |
| 3 | Note in both plans that this button is the one exception to "a lock is permanent" | `docs/plans/hisab.md`, `docs/deploy.md` |
| 4 | New free preview for you to try | – |

🟧 **NEW · UPDATE 3** · 24 Dec 2026, 22:54 IST · you approved

All steps are done. You asked to publish, so it went live instead of to a preview. 7 new API tests and one new Chrome test pass, and so do all older ones. The button was not pressed on the live data.

## 8. Tests
🟩 **NEW · UPDATE 2** · 24 Dec 2026, 22:48 IST · tests

| Covers | Test |
|---|---|
| AC1, E6, E9 | Data with history and a lock, then clear: only the admin remains, also in Firebase logins |
| AC2 | A user, and nobody logged in, are refused |
| AC3, E7 | Wrong word, wrong password, or a login older than 5 minutes: nothing is deleted |
| AC4, E5 | Admin still works; a cleared user is out at once; the same username can be made again |
| E1 | Users save without pause during a clear: nothing is left at the end |
| E2, E8 | 5,000 entries; and a clear stopped halfway, then run again |
| E3, E4 | Clear twice, and clear an empty app |
| Screen | Whole flow in Chrome |

## 9. Dry run and undo
🟩 **NEW · UPDATE 2** · 24 Dec 2026, 22:48 IST · dry run

- Saves check the user and the account inside the same transaction: checked in code (`web/server/entries.ts`).
- The 20,000 deletes a day include history. More than that would need a second day (E2): assumption from Google's documents.
- **There is no undo.** Only a backup file brings data back, and users then need new PINs.
- Tests run only on the local Firebase. I will not press the button on your live data.

## 10. Decisions log
🟩 **NEW · UPDATE 2** · 24 Dec 2026, 22:48 IST · your answers

| ID | Decision | Why |
|---|---|---|
| Q1 | Everything goes except the admin | Your choice |
| Q2 | Locked records are deleted too | Your choice. I advised against it: whoever has the admin password can erase settled records |
| Q3 | Count, the word DELETE, and the password | Protects against a wrong tap or an unlocked phone |

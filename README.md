# CenturyCash

Cash in and cash out for one business: one admin, many users, many cash accounts,
in English, Hindi and Gujarati. The plan is in [docs/plans/hisab.md](docs/plans/hisab.md).

The pages and the API are TypeScript, in `web/`. Needs Node 22.18 or later, Java 21 or
later, and the Firebase CLI. The API tests also need Python 3.14 with uv.

## Run on this computer

First time:

```sh
cp .env.example .env    # then set ADMIN_USERNAME and ADMIN_PASSWORD in it
(cd web && npm install)
```

Then `./start.sh` and open http://localhost:5173.

## Logins

- **Admin:** `ADMIN_USERNAME` and `ADMIN_PASSWORD` (8 or more characters). To change
  the login, change the values and restart, or run `npm run set-admin` in `web/`. This
  also logs the admin out everywhere.
- **Users:** a username and a 6-digit PIN that the admin sets on the Users page.

## Test

```sh
cd api && uv run python -m pytest     # API behaviour, needs the local Firebase from ./start.sh
cd web && npm run test:api            # inside the API and backups, needs the same
cd web && npm test                    # screens and languages
cd web && npm run e2e                 # whole app in Chrome, starts its own Firebase
```

## Put it online and make backups

See [docs/deploy.md](docs/deploy.md).

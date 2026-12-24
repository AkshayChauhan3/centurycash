# CenturyCash

Cash in and cash out for one business: one admin, many users, many cash accounts,
in English, Hindi and Gujarati. The plan is in [docs/plans/hisab.md](docs/plans/hisab.md).

Needs Python 3.14 with uv, Node 22, Java 21 or later, and the Firebase CLI.

## Run on this computer

First time:

```sh
cp api/.env.example api/.env    # then set ADMIN_USERNAME and ADMIN_PASSWORD in it
(cd api && uv sync)
(cd web && npm install)
```

Then `./start.sh` and open http://localhost:5173.

## Logins

- **Admin:** `ADMIN_USERNAME` and `ADMIN_PASSWORD` (8 or more characters). To change
  the login, change the values and restart. This also logs the admin out everywhere.
- **Users:** a username and a 6-digit PIN that the admin sets on the Users page.

## Test

```sh
cd api && uv run python -m pytest     # needs the local Firebase from ./start.sh
cd web && npm test                    # screens and languages
cd web && npm run e2e                 # whole app in Chrome, starts its own Firebase
```

## Put it online

See [docs/deploy.md](docs/deploy.md).

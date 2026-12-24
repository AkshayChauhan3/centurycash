# Hisab

Cash in and cash out for one business. The plan is in [docs/plans/hisab.md](docs/plans/hisab.md).

Needs Python 3.14 with uv, Node 22, Java 21 or later, and the Firebase CLI.

## Run locally

First time: `cd api && uv sync`, then `cd web && npm install`.

Use three terminals, each starting in the project folder:

```sh
firebase emulators:start --project demo-hisab
```

```sh
cd api
export GOOGLE_CLOUD_PROJECT=demo-hisab FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
uv run uvicorn app.main:app --reload
```

```sh
cd web
npm run dev
```

Open http://localhost:5173.

## Test

With the local Firebase running:

```sh
cd api && uv run python -m pytest
```

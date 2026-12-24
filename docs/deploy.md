# Put CenturyCash online

Pages and API run on Netlify (Free plan). Logins and data are in Firebase (free Spark
plan). No card is needed. Replace `PROJECT` with your Firebase project id, and run
everything from the project folder.

## 1. Prepare Firebase (once)

1. **Authentication → Sign-in method:** turn on Email/Password.
2. **Authentication → Settings → User actions:** turn off "Enable create (sign-up)".
3. Log in on this computer:

   ```sh
   firebase login
   gcloud auth login
   gcloud auth application-default login
   gcloud config set project PROJECT
   gcloud auth application-default set-quota-project PROJECT
   ```

4. Create the database in Ohio, next to Netlify's free servers. The place cannot be
   changed later.

   ```sh
   gcloud firestore databases create --location=us-east5
   firebase deploy --only firestore --project PROJECT
   (cd web && npm run check-indexes -- --live PROJECT)
   ```

   Indexes take a few minutes. Repeat the last line until it says all are ready.

5. Register a web app and note its `apiKey`. This key is public by design.

   ```sh
   firebase apps:create WEB CenturyCash --project PROJECT
   firebase apps:sdkconfig WEB --project PROJECT
   ```

## 2. The key for the API (once)

This key can read and change all data and logins. Never send it to anyone.

```sh
gcloud services enable iam.googleapis.com
gcloud iam service-accounts create centurycash-api
for role in datastore.user firebaseauth.admin; do
  gcloud projects add-iam-policy-binding PROJECT --condition=None \
    --member=serviceAccount:centurycash-api@PROJECT.iam.gserviceaccount.com --role=roles/$role
done
gcloud iam service-accounts keys create centurycash-service-account.json \
  --iam-account=centurycash-api@PROJECT.iam.gserviceaccount.com
```

Then connect Netlify and store the settings:

```sh
npm install -g netlify-cli
netlify login
netlify sites:create
netlify env:set GOOGLE_CLOUD_PROJECT PROJECT
netlify env:set FIREBASE_WEB_API_KEY API_KEY
netlify env:set GOOGLE_KEY "$(cat centurycash-service-account.json)" --secret \
  --context production deploy-preview branch-deploy
rm centurycash-service-account.json
```

## 3. The admin login

Put `ADMIN_USERNAME` and `ADMIN_PASSWORD` (8 or more characters) in `.env`, then:

```sh
(cd web && npm run set-admin -- --live PROJECT)
```

Run it again to change the login. The password is never stored on Netlify.

## 4. Release

```sh
netlify deploy           # a preview, free
netlify deploy --prod    # the live site, 15 of the 300 monthly credits
```

A preview uses the **live data**. Try it only with an account named "Test". A lock can
never be undone, so never lock a real account as a test.

On a phone: open `/voice-test` and check speaking and reading aloud in all three
languages. Then log in, add an entry with a spoken Gujarati note, and read it aloud.

## Backups

Nothing is backed up by itself. Once a week, and before every release:

```sh
(cd web && npm run backup -- --live PROJECT)
```

The file is saved in `backups/`. It holds all cash records, so keep it private, and keep
a copy away from this computer.

To restore, the database must be empty:

```sh
(cd web && npm run restore -- ../backups/FILE.json --live PROJECT)
(cd web && npm run set-admin -- --live PROJECT)
```

In a new Firebase project, also set a new PIN for every user. PINs are not in a backup.

## Clear all data

Admin → Settings → **Clear all data** deletes every entry, account and user, **locked hisab
too**. It asks for the word DELETE and the admin password. Only the admin login stays.
There is no undo: make a backup first.

## When something goes wrong

- **Bad release:** in Netlify, open **Deploys**, choose the previous one and press
  **Publish deploy**. This is free.
- **Key leaked:** make a new key and store it as in part 2, release, then delete the old one:
  `gcloud iam service-accounts keys list --iam-account=centurycash-api@PROJECT.iam.gserviceaccount.com`
  and `gcloud iam service-accounts keys delete KEY_ID --iam-account=...`.
- **"Site not available":** the monthly Netlify credits are used up. The data is safe.
- **"Today's free limit is used up":** Firestore's daily limit. It resets every day.

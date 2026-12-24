# Put CenturyCash online

Replace `PROJECT` with your Firebase project id. Run everything from the project folder.

## 1. Test Gujarati speech on real phones (free, no card)

1. Create a project at https://console.firebase.google.com on the free Spark plan.
2. Run:

   ```sh
   firebase login
   (cd web && npx vite build)
   firebase deploy --only hosting --config firebase.voice-test.json --project PROJECT
   ```

3. Open `https://PROJECT.web.app/voice-test` on an Android phone and an iPhone, in the
   browser and from the home screen. Speak in all three languages.

Only this one page works there; the rest needs step 2 onwards. If Gujarati fails on a
phone people use, voice notes should move to Google Cloud Speech-to-Text (plan, D3).
Afterwards remove the page: `firebase hosting:disable --project PROJECT`.

## 2. Prepare the project (needs a card)

1. In the Firebase console, switch to the **Blaze** plan and set a budget alert.
2. **Authentication → Sign-in method:** turn on Email/Password.
3. **Authentication → Settings → User actions:** turn off "Enable create (sign-up)".
4. **Firestore Database:** create the default database in **asia-south1 (Mumbai)**.
   The place cannot be changed later.
5. **Project settings → General:** add a Web app and copy its API key (`apiKey`).
   This key is public by design. Do not create or download any service account key.
6. Install the [Google Cloud CLI](https://cloud.google.com/sdk/docs/install), then:

   ```sh
   gcloud auth login
   gcloud auth application-default login
   gcloud config set project PROJECT
   gcloud services enable run.googleapis.com cloudbuild.googleapis.com \
     artifactregistry.googleapis.com secretmanager.googleapis.com texttospeech.googleapis.com
   ```

## 3. Rules, indexes and backups

```sh
firebase deploy --only firestore --project PROJECT
(cd api && GOOGLE_CLOUD_PROJECT=PROJECT uv run python -m scripts.check_live_queries)
gcloud firestore backups schedules create --database='(default)' --recurrence=daily --retention=7d
```

Indexes take a few minutes. Repeat the second line until it says all are ready.

## 4. A Google identity and the admin password

```sh
gcloud iam service-accounts create centurycash
for role in datastore.user firebaseauth.admin secretmanager.secretAccessor serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding PROJECT --condition=None \
    --member=serviceAccount:centurycash@PROJECT.iam.gserviceaccount.com --role=roles/$role
done
read -rs PASSWORD && printf %s "$PASSWORD" | gcloud secrets create admin-password --data-file=-
```

The last line waits for you to type the password (8 or more characters) and press Enter.

## 5. Deploy

```sh
gcloud run deploy centurycash --source . --region asia-south1 --allow-unauthenticated \
  --service-account centurycash@PROJECT.iam.gserviceaccount.com --max-instances 2 \
  --set-env-vars GOOGLE_CLOUD_PROJECT=PROJECT,FIREBASE_WEB_API_KEY=API_KEY,ADMIN_USERNAME=admin \
  --set-secrets ADMIN_PASSWORD=admin-password:latest
```

"Allow unauthenticated" only lets the login page open. Every other request needs a login.

## 6. Check on a phone

Create an account named "Test", a user, and an entry with a spoken Gujarati note. Read it
aloud, then lock "Test". A lock can never be undone, so do not test with a real account.
Turn "Test" off afterwards.

## Later

- **New version:** repeat step 5.
- **Go back:** `gcloud run services update-traffic centurycash --region asia-south1 --to-revisions REVISION=100`
  (see `gcloud run revisions list --service centurycash --region asia-south1`).
- **New admin password:** `gcloud secrets versions add admin-password --data-file=-`, then step 5.

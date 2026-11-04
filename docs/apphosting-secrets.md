# App Hosting secrets and Prisma migrations

Firebase MCP and the CLI in CI require an authenticated Google account. Run these steps **on your machine** after `firebase login` (or with a service account that has Secret Manager + Firebase permissions).

## 1. Prerequisites

- [Firebase CLI](https://firebase.google.com/docs/cli) v13.15.4+ (`npm i -g firebase-tools` or `npx firebase-tools`)
- Project selected: `firebase use <your-project-id>`
- Backend id from `firebase.json` → `apphosting` → `backendId` (this repo uses **`shachaf`**)
- Backend region if prompted (often **`us-east4`** for App Hosting)

## 2. Create secrets in Cloud Secret Manager

**Recommended:** push every value from a **local `.env`** (the file is in `.gitignore` — never commit it). From the repo root, after `firebase login` and with `FIREBASE_PROJECT_ID` or `NEXT_PUBLIC_FIREBASE_PROJECT_ID` set inside that file:

```bash
cd /path/to/repo
npm run apphosting:push-secrets
# equivalent: ./scripts/push-apphosting-secrets.sh .env
# or: ./scripts/push-apphosting-secrets.sh   # uses .env automatically if present
```

The script runs `apphosting:secrets:set` for each name used in `apphosting.yaml`, including Firebase web config, public app URL (`NEXT_PUBLIC_APP_URL` via `apphosting-app-url`), InvoiceDataExtraction API key, and Admin credentials. **Do not** set `AUTH_URL` / `NEXTAUTH_URL` on App Hosting (see comments in `apphosting.yaml`). Empty variables are skipped (set them in `.env` before deploy or create those secrets manually).

For InvoiceDataExtraction, keep the secret value only in local `.env` / Secret Manager:

```env
INVOICE_DATA_EXTRACTION_API_KEY=replace_me
INVOICE_DATA_EXTRACTION_BASE_URL=https://api.invoicedataextraction.com/v1
INVOICE_EXTRACTION_PROVIDER=invoice_data_extraction
INVOICE_DATA_EXTRACTION_POLL_INTERVAL_MS=5000
```

`INVOICE_DATA_EXTRACTION_API_BASE_URL` is still accepted as a backward-compatible alias. Polling is clamped to a minimum of 5000 ms to respect the vendor API limit.

**Manual alternative** (same names as in `apphosting.yaml`):

```bash
cd /path/to/repo
export BACKEND=shachaf
export PROJECT=YOUR_PROJECT_ID

set -a && source .env && set +a

printf '%s' "$DATABASE_URL" | npx firebase-tools apphosting:secrets:set apphosting-database-url --project "$PROJECT" --data-file - --force
printf '%s' "$AUTH_SECRET" | npx firebase-tools apphosting:secrets:set apphosting-auth-secret --project "$PROJECT" --data-file - --force
printf '%s' "$AUTH_GOOGLE_ID" | npx firebase-tools apphosting:secrets:set apphosting-auth-google-id --project "$PROJECT" --data-file - --force
printf '%s' "$AUTH_GOOGLE_SECRET" | npx firebase-tools apphosting:secrets:set apphosting-auth-google-secret --project "$PROJECT" --data-file - --force
printf '%s' "$OPENAI_API_KEY" | npx firebase-tools apphosting:secrets:set apphosting-openai-api-key --project "$PROJECT" --data-file - --force
printf '%s' "$GEMINI_API_KEY" | npx firebase-tools apphosting:secrets:set apphosting-gemini-api-key --project "$PROJECT" --data-file - --force
printf '%s' "$INVOICE_DATA_EXTRACTION_API_KEY" | npx firebase-tools apphosting:secrets:set apphosting-invoice-ide-api-key --project "$PROJECT" --data-file - --force
printf '%s' "$NEXT_PUBLIC_FIREBASE_API_KEY" | npx firebase-tools apphosting:secrets:set apphosting-web-api-key --project "$PROJECT" --data-file - --force
printf '%s' "$NEXT_PUBLIC_FIREBASE_APP_ID" | npx firebase-tools apphosting:secrets:set apphosting-web-app-id --project "$PROJECT" --data-file - --force
printf '%s' "$NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN" | npx firebase-tools apphosting:secrets:set apphosting-web-auth-domain --project "$PROJECT" --data-file - --force
printf '%s' "$NEXT_PUBLIC_FIREBASE_PROJECT_ID" | npx firebase-tools apphosting:secrets:set apphosting-firebase-project-id --project "$PROJECT" --data-file - --force
printf '%s' "$NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET" | npx firebase-tools apphosting:secrets:set apphosting-web-storage-bucket --project "$PROJECT" --data-file - --force
printf '%s' "$NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID" | npx firebase-tools apphosting:secrets:set apphosting-web-messaging-sender-id --project "$PROJECT" --data-file - --force
printf '%s' "$NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID" | npx firebase-tools apphosting:secrets:set apphosting-web-measurement-id --project "$PROJECT" --data-file - --force
printf '%s' "$NEXT_PUBLIC_FIREBASE_DATABASE_URL" | npx firebase-tools apphosting:secrets:set apphosting-firebase-database-url --project "$PROJECT" --data-file - --force
printf '%s' "$NEXT_PUBLIC_APP_URL" | npx firebase-tools apphosting:secrets:set apphosting-app-url --project "$PROJECT" --data-file - --force
printf '%s' "$FIREBASE_CLIENT_EMAIL" | npx firebase-tools apphosting:secrets:set apphosting-firebase-client-email --project "$PROJECT" --data-file - --force
printf '%s' "$FIREBASE_PRIVATE_KEY" | npx firebase-tools apphosting:secrets:set apphosting-firebase-private-key --project "$PROJECT" --data-file - --force
```

## 3. Grant the App Hosting backend access to secrets

If `--force` did not attach all secrets to the backend:

```bash
npx firebase-tools apphosting:secrets:grantaccess \
  apphosting-database-url,apphosting-auth-secret,apphosting-auth-google-id,apphosting-auth-google-secret,apphosting-openai-api-key,apphosting-gemini-api-key,apphosting-invoice-ide-api-key,apphosting-web-api-key,apphosting-web-app-id,apphosting-web-auth-domain,apphosting-firebase-project-id,apphosting-web-storage-bucket,apphosting-web-messaging-sender-id,apphosting-web-measurement-id,apphosting-firebase-database-url,apphosting-app-url,apphosting-firebase-client-email,apphosting-firebase-private-key \
  -b "$BACKEND" \
  -l us-east4 \
  --project "$PROJECT"
```

Use your real **App Hosting backend region** for `-l` if it is not `us-east4` (Firebase console → App Hosting → backend details). Omitting `-l` can trigger a generic CLI error after partially succeeding.

## 4. What stays in `apphosting.yaml` on Git

The committed `apphosting.yaml` lists **secret names** and **non-sensitive defaults** only (for example `APP_DATA_SOURCE`, static third-party API base URLs). Project IDs, Firebase domains, hosted app URLs, and keys live in **Secret Manager**, populated from your local `.env` via the push script — they should **not** appear on the remote branch.

Optional: **Firebase console → App Hosting → your backend → Environment** can override YAML for specific keys.

## 5. Prisma migrations vs Firebase

**Firestore** does not run Prisma. `DATABASE_URL` must be a **PostgreSQL** connection string (e.g. **Cloud SQL**, Supabase, Neon).

Run migrations where the database is reachable:

```bash
export DATABASE_URL="postgresql://..."
npx prisma migrate deploy
# or during development:
npx prisma db push
```

Typical options:

- **Cloud Build** trigger on `main` that runs `prisma migrate deploy` with `DATABASE_URL` from Secret Manager.
- **Cloud Run job** or local admin machine with VPC to Cloud SQL.

## 6. If Firebase MCP is used from Cursor

Use the Firebase MCP **login** flow, then re-run backend or secret operations from the IDE. MCP cannot set secrets without that login. // pragma: allowlist secret

## 7. Troubleshooting: error resolving secret version // pragma: allowlist secret

If App Hosting fails with **Error resolving secret version** for a path like `projects/.../secrets/<short-name>/versions/latest`, Cloud Secret Manager could not supply that value to your backend. Common fixes: // pragma: allowlist secret

1. **Create the secret** in the same Google Cloud project, using the exact `<short-name>` from the error (for example `apphosting-web-api-key`). Run the `apphosting:secrets:set` commands from section 2 so the name matches the `secret:` entry in `apphosting.yaml`. // pragma: allowlist secret
2. **Grant the backend access** to an existing secret: run `apphosting:secrets:grantaccess` with `<short-name>`, `--backend shachaf`, and `--project <your-project-id>`. Pass `-l <region>` if the CLI requires it (often `us-east4`). For all secrets at once, use the comma-separated list in section 3. // pragma: allowlist secret
3. **Confirm the project** in the error URL matches the project you selected in the Firebase CLI and your App Hosting backend. // pragma: allowlist secret

See the Firebase documentation for App Hosting **secret parameters** (linked from the official error message). // pragma: allowlist secret

## 8. Rotate keys

If `apphosting.yaml` ever contained real private keys or API keys in git, **rotate** those credentials in Google Cloud / OpenAI / IDE provider, then update secrets with `apphosting:secrets:set` again.

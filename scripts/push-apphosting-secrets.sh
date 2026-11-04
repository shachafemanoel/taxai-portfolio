#!/usr/bin/env bash
# Load secrets from a local env file and push to Firebase App Hosting / Secret Manager.
# Usage: ./scripts/push-apphosting-secrets.sh [.env]
# Default path is .env in the repo root when omitted and that file exists.
#
# If the CLI asks "add this secret to apphosting.yaml?", answer n — this repo already
# declares them in apphosting.yaml. Afterward run the printed grantaccess command.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${1:-}"
if [[ -z "$ENV_FILE" ]]; then
  if [[ -f "$REPO_ROOT/.env" ]]; then
    ENV_FILE="$REPO_ROOT/.env"
  else
    echo "Usage: $0 <path-to-env-file>" >&2
    echo "Or create $REPO_ROOT/.env (gitignored) and run $0 with no arguments." >&2
    exit 1
  fi
elif [[ ! "$ENV_FILE" = /* ]]; then
  ENV_FILE="$REPO_ROOT/$ENV_FILE"
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Env file not found: $ENV_FILE" >&2
  exit 1
fi

# shellcheck disable=SC1090
set -a
source "$ENV_FILE"
set +a

PROJECT="${FIREBASE_PROJECT_ID:-${NEXT_PUBLIC_FIREBASE_PROJECT_ID:-}}"
if [[ -z "$PROJECT" ]]; then
  echo "Set FIREBASE_PROJECT_ID or NEXT_PUBLIC_FIREBASE_PROJECT_ID in the env file." >&2
  exit 1
fi

BACKEND="${APPHOSTING_BACKEND:-shachaf}"
LOCATION="${APPHOSTING_LOCATION:-us-east4}"

FB="npx -y firebase-tools@latest"

push_secret() {
  local name="$1"
  local value="$2"
  if [[ -z "$value" ]]; then
    echo "Skipping $name (empty)" >&2
    return 0
  fi
  printf '%s' "$value" | $FB apphosting:secrets:set "$name" --project "$PROJECT" --data-file - --force
}

normalize_auth_domain() {
  local auth_domain="$1"
  if [[ -z "$auth_domain" ]]; then
    return 0
  fi

  if [[ "$auth_domain" == *.hosted.app ]]; then
    local normalized="${PROJECT}.firebaseapp.com"
    echo "Warning: NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN must use firebaseapp.com for Firebase Auth helpers on App Hosting. Using $normalized instead of $auth_domain." >&2
    printf '%s' "$normalized"
    return 0
  fi

  printf '%s' "$auth_domain"
}

push_secret apphosting-database-url "${DATABASE_URL:-}"
push_secret apphosting-auth-secret "${AUTH_SECRET:-}"
push_secret apphosting-auth-google-id "${AUTH_GOOGLE_ID:-}"
push_secret apphosting-auth-google-secret "${AUTH_GOOGLE_SECRET:-}"
push_secret apphosting-openai-api-key "${OPENAI_API_KEY:-}"
push_secret apphosting-gemini-api-key "${GEMINI_API_KEY:-${GOOGLE_AI_API_KEY:-}}"
push_secret apphosting-invoice-ide-api-key "${INVOICE_DATA_EXTRACTION_API_KEY:-}"
push_secret apphosting-web-api-key "${NEXT_PUBLIC_FIREBASE_API_KEY:-}"
push_secret apphosting-web-app-id "${NEXT_PUBLIC_FIREBASE_APP_ID:-}"
AUTH_DOMAIN_VAL="$(normalize_auth_domain "${NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:-}")"
push_secret apphosting-web-auth-domain "$AUTH_DOMAIN_VAL"
push_secret apphosting-firebase-project-id "${NEXT_PUBLIC_FIREBASE_PROJECT_ID:-${FIREBASE_PROJECT_ID:-}}"
push_secret apphosting-web-storage-bucket "${NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:-${FIREBASE_STORAGE_BUCKET:-}}"
push_secret apphosting-web-messaging-sender-id "${NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID:-}"
push_secret apphosting-web-measurement-id "${NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID:-}"
push_secret apphosting-firebase-database-url "${NEXT_PUBLIC_FIREBASE_DATABASE_URL:-${FIREBASE_DATABASE_URL:-}}"
push_secret apphosting-firebase-appcheck-site-key "${NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY:-${NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY:-${NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY:-}}}"
# Prefer APPHOSTING_SITE_URL so local NEXTAUTH_URL can stay http://localhost:3001
APP_URL_VAL="${APPHOSTING_SITE_URL:-${NEXT_PUBLIC_APP_URL:-${AUTH_URL:-${NEXTAUTH_URL:-}}}}"
push_secret apphosting-app-url "$APP_URL_VAL"
push_secret apphosting-firebase-client-email "${FIREBASE_CLIENT_EMAIL:-}"
push_secret apphosting-firebase-private-key "${FIREBASE_PRIVATE_KEY:-}"
# Optional (only if listed in apphosting.yaml — create + grantaccess after uncommenting there):
push_secret apphosting-cron-secret "${CRON_SECRET:-}"
push_secret apphosting-telegram-bot-token "${TELEGRAM_BOT_TOKEN:-}"
push_secret apphosting-smtp-user "${SMTP_USER:-}"
push_secret apphosting-smtp-pass "${SMTP_PASS:-}"
push_secret apphosting-smtp-from "${SMTP_FROM:-}"
push_secret apphosting-accountant-email "${ACCOUNTANT_EMAIL:-}"
push_secret apphosting-google-drive-folder-id "${GOOGLE_DRIVE_FOLDER_ID:-}"

# Must match secret: names in apphosting.yaml (omit secrets not yet created in Secret Manager).
SECRETS_FOR_BACKEND="apphosting-database-url,apphosting-auth-secret,apphosting-auth-google-id,apphosting-auth-google-secret,apphosting-openai-api-key,apphosting-gemini-api-key,apphosting-invoice-ide-api-key,apphosting-web-api-key,apphosting-web-app-id,apphosting-web-auth-domain,apphosting-firebase-project-id,apphosting-web-storage-bucket,apphosting-web-messaging-sender-id,apphosting-web-measurement-id,apphosting-firebase-database-url,apphosting-app-url,apphosting-firebase-client-email,apphosting-firebase-private-key"

echo "Done. Grant backend access if the CLI did not attach all secrets (-l matches App Hosting region):" >&2
echo "  $FB apphosting:secrets:grantaccess $SECRETS_FOR_BACKEND -b $BACKEND -l $LOCATION --project $PROJECT" >&2

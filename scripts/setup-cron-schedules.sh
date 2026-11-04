#!/usr/bin/env bash
# Sets up Cloud Scheduler jobs for all TaxAI cron endpoints.
# Run once after deploying the App Hosting backend.
#
# Prerequisites:
#   1. Firebase CLI authenticated: firebase login
#   2. gcloud CLI authenticated: gcloud auth login
#   3. CRON_SECRET secret created: npm run apphosting:push-secrets
#   4. App Hosting backend deployed and BACKEND_URL known
#
# Usage:
#   ./scripts/setup-cron-schedules.sh <BACKEND_URL> <CRON_SECRET>
#   Example:
#   ./scripts/setup-cron-schedules.sh \
#     https://shachaf--taxai-1d1b4.us-east4.hosted.app \
#     $(gcloud secrets versions access latest --secret=apphosting-cron-secret)

set -euo pipefail

BACKEND_URL="${1:?Usage: $0 <BACKEND_URL> <CRON_SECRET>}"
CRON_SECRET="${2:?Usage: $0 <BACKEND_URL> <CRON_SECRET>}"

PROJECT="taxai-1d1b4"
REGION="us-east4"
AUTH_HEADER="Bearer ${CRON_SECRET}"

echo "Setting up Cloud Scheduler jobs for project ${PROJECT}..."
echo "Backend: ${BACKEND_URL}"
echo ""

# ── Helper ───────────────────────────────────────────────────────────────────
create_or_update_job() {
  local JOB_NAME="$1"
  local SCHEDULE="$2"
  local PATH="$3"
  local DESCRIPTION="$4"

  echo "  → ${JOB_NAME}: ${SCHEDULE}"
  gcloud scheduler jobs create http "${JOB_NAME}" \
    --project="${PROJECT}" \
    --location="${REGION}" \
    --schedule="${SCHEDULE}" \
    --uri="${BACKEND_URL}${PATH}" \
    --http-method=GET \
    --headers="Authorization=${AUTH_HEADER}" \
    --time-zone="Asia/Jerusalem" \
    --description="${DESCRIPTION}" \
    --attempt-deadline=540s \
    --max-retry-attempts=2 \
    2>/dev/null || \
  gcloud scheduler jobs update http "${JOB_NAME}" \
    --project="${PROJECT}" \
    --location="${REGION}" \
    --schedule="${SCHEDULE}" \
    --uri="${BACKEND_URL}${PATH}" \
    --http-method=GET \
    --headers="Authorization=${AUTH_HEADER}" \
    --time-zone="Asia/Jerusalem" \
    --description="${DESCRIPTION}" \
    --attempt-deadline=540s \
    --max-retry-attempts=2
}

# ── Cron jobs ─────────────────────────────────────────────────────────────────

# Nightly data repair — 2 AM Israel time, every day
create_or_update_job \
  "taxai-data-repair" \
  "0 2 * * *" \
  "/api/cron/data-repair" \
  "Nightly: auto-fix safe Firestore issues and queue review items"

# Daily automation sweep — 6 AM Israel time, every day
create_or_update_job \
  "taxai-daily-automation" \
  "0 6 * * *" \
  "/api/cron/automation" \
  "Daily: Gmail import, insights alerts, monthly close, review reminders"

# Gmail scan — every Sunday at 7 AM Israel time
create_or_update_job \
  "taxai-gmail-scan" \
  "0 7 * * 0" \
  "/api/cron/scan-gmail" \
  "Weekly: scan Gmail for new invoices"

# Alert check — daily at 8 AM Israel time
create_or_update_job \
  "taxai-alerts" \
  "0 8 * * *" \
  "/api/cron/alerts" \
  "Daily: pending review alerts, VAT deadline reminders"

# Monthly report — 1st of each month at 7 AM
create_or_update_job \
  "taxai-monthly-report" \
  "0 7 1 * *" \
  "/api/cron/send-report" \
  "Monthly: send accountant report"

echo ""
echo "✅ All Cloud Scheduler jobs created/updated."
echo ""
echo "Verify in the console:"
echo "  https://console.cloud.google.com/cloudscheduler?project=${PROJECT}"
echo ""
echo "Or list via CLI:"
echo "  gcloud scheduler jobs list --project=${PROJECT} --location=${REGION}"

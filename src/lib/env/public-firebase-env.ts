/**
 * `NEXT_PUBLIC_*` variables for the Firebase Web SDK and client-side helpers.
 * On App Hosting these are bound from secrets in `apphosting.yaml` at build time.
 * Safe to import from Client Components (no server secrets).
 */

function trim(value: string | undefined) {
  const t = value?.trim();
  return t || undefined;
}

export function getNextPublicFirebaseApiKey() {
  return trim(process.env.NEXT_PUBLIC_FIREBASE_API_KEY);
}

export function getNextPublicFirebaseAuthDomain() {
  return trim(process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN);
}

export function getNextPublicFirebaseProjectId() {
  return trim(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
}

export function getNextPublicFirebaseStorageBucket() {
  return trim(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET);
}

export function getNextPublicFirebaseMessagingSenderId() {
  return trim(process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID);
}

export function getNextPublicFirebaseAppId() {
  return trim(process.env.NEXT_PUBLIC_FIREBASE_APP_ID);
}

export function getNextPublicFirebaseMeasurementId() {
  return trim(process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID);
}

export function getNextPublicFirebaseDatabaseUrl() {
  return trim(process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL);
}

export function getNextPublicFirebaseAuthEmulatorHost() {
  return trim(process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST);
}

export function getNextPublicFirestoreEmulatorHost() {
  return trim(process.env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST);
}

export function getNextPublicFirestoreDatabaseId() {
  return trim(process.env.NEXT_PUBLIC_FIRESTORE_DATABASE_ID);
}

export function getNextPublicFirebaseStorageEmulatorHost() {
  return trim(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_EMULATOR_HOST);
}

export function shouldUseFirebaseClientEmulators() {
  return process.env.NODE_ENV === 'development';
}

export function getNextPublicAppUrl() {
  return trim(process.env.NEXT_PUBLIC_APP_URL);
}

/** When unset (local dev), match previous hard-coded email/link fallbacks. */
export function getPublicAppUrlOrDevDefault() {
  return getNextPublicAppUrl() || 'http://localhost:3001';
}

/** Must match deploy region of callable Genkit / HTTPS functions. */
export function getNextPublicFirebaseFunctionsRegion() {
  return trim(process.env.NEXT_PUBLIC_FIREBASE_FUNCTIONS_REGION) || 'us-central1';
}

export function getNextPublicFirebaseAppCheckSiteKey() {
  return (
    trim(process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY) ||
    trim(process.env.NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY) ||
    trim(process.env.NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY)
  );
}

export function getNextPublicFirebaseAppCheckDebugToken() {
  return (
    trim(process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN) ||
    trim(process.env.NEXT_PUBLIC_FIREBASE_APP_CHECK_DEBUG_TOKEN)
  );
}

export function isNextPublicFirebaseLocalAuthBypass() {
  return process.env.NEXT_PUBLIC_FIREBASE_LOCAL_AUTH_BYPASS === 'true';
}

export function isNextPublicShowInternalTools() {
  return process.env.NEXT_PUBLIC_SHOW_INTERNAL_TOOLS === 'true';
}

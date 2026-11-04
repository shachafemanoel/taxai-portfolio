/**
 * Server-side environment variables injected on Firebase App Hosting from
 * Secret Manager (see root `apphosting.yaml` and `scripts/push-apphosting-secrets.sh`).
 * Use these getters instead of scattered `process.env` reads so local `.env` and
 * hosted secrets stay aligned.
 *
 * Do not import this module from Client Components — secrets would be exposed.
 */

function trim(value: string | undefined): string | undefined {
  const t = value?.trim();
  return t || undefined;
}

function normalizePrivateKey(value?: string | null) {
  return value?.replace(/\\n/g, '\n');
}

function normalizeModelId(value: string | undefined): string | undefined {
  return trim(value)?.replace(/^models\//, '').replace(/^(googleai|vertexai)\//, '');
}

function isPreviewOrExperimentalModel(modelId: string) {
  return /(?:preview|experimental)/i.test(modelId);
}

// --- Database (secret: apphosting-database-url) ---

export function getDatabaseUrl() {
  return trim(process.env.DATABASE_URL);
}

// --- Auth.js (secrets: apphosting-auth-*) ---

export function getAuthSecret() {
  return trim(process.env.AUTH_SECRET);
}

export function getAuthGoogleId() {
  return trim(process.env.AUTH_GOOGLE_ID);
}

export function getAuthGoogleSecret() {
  return trim(process.env.AUTH_GOOGLE_SECRET);
}

// --- AI & external APIs ---

export function getGeminiApiKey() {
  return (
    trim(process.env.GEMINI_API_KEY) ||
    trim(process.env.GOOGLE_AI_API_KEY) ||
    trim(process.env.GOOGLE_API_KEY)
  );
}

export function getGeminiFlashModelId(): string {
  const configured = normalizeModelId(process.env.GEMINI_FLASH_MODEL);
  if (!configured || isPreviewOrExperimentalModel(configured)) {
    return 'gemini-2.5-flash';
  }
  return configured;
}

export function getGeminiProModelId(): string {
  const configured = normalizeModelId(process.env.GEMINI_PRO_MODEL);
  if (!configured || isPreviewOrExperimentalModel(configured)) {
    return 'gemini-2.5-pro';
  }
  return configured;
}

export function getGeminiEmbeddingModelId(): string {
  const configured = normalizeModelId(
    process.env.GEMINI_EMBEDDING_MODEL || process.env.GOOGLE_EMBEDDING_MODEL,
  );
  if (!configured || configured === 'text-embedding-004') {
    return 'gemini-embedding-001';
  }
  return configured;
}


export function getHuggingFaceApiKey() {
  return (
    trim(process.env.HUGGINGFACE_API_KEY) ||
    trim(process.env.HF_API_KEY) ||
    trim(process.env.HF_TOKEN)
  );
}

export function getOpenAiApiKey() {
  return trim(process.env.OPENAI_API_KEY) || trim(process.env.OPENAI_KEY);
}

export function getInvoiceDataExtractionApiKey() {
  return (
    trim(process.env.INVOICE_DATA_EXTRACTION_API_KEY) ||
    trim(process.env.IDE_API_KEY)
  );
}

export function getInvoiceDataExtractionApiBaseUrl() {
  return (
    trim(process.env.INVOICE_DATA_EXTRACTION_BASE_URL) ||
    trim(process.env.INVOICE_DATA_EXTRACTION_API_BASE_URL) ||
    'https://api.invoicedataextraction.com/v1'
  );
}

/** Raw env only (no default). Use for settings fallbacks. */
export function getGoogleDriveFolderIdFromEnv() {
  return trim(process.env.GOOGLE_DRIVE_FOLDER_ID);
}

export function getGemmaModelId(): string {
  return trim(process.env.GEMMA_MODEL_ID) || 'google/gemma-2-2b-it';
}


/** Invoice pipeline default when unset. */
export function getGoogleDriveFolderId() {
  return getGoogleDriveFolderIdFromEnv() || 'root';
}

// --- Cron & integrations (secrets: apphosting-cron-secret, apphosting-telegram-*, apphosting-smtp-*, …) ---

export function getCronSecret() {
  return trim(process.env.CRON_SECRET);
}

export function getTelegramBotToken() {
  return trim(process.env.TELEGRAM_BOT_TOKEN);
}

export function getSmtpHost() {
  return trim(process.env.SMTP_HOST) || 'smtp.gmail.com';
}

export function getSmtpPort() {
  return parseInt(process.env.SMTP_PORT || '587', 10);
}

export function getSmtpSecure() {
  return process.env.SMTP_SECURE === 'true';
}

export function getSmtpUser() {
  return trim(process.env.SMTP_USER);
}

export function getSmtpPass() {
  return trim(process.env.SMTP_PASS);
}

export function getSmtpFrom() {
  return trim(process.env.SMTP_FROM) || getSmtpUser();
}

export function getAccountantEmail() {
  return trim(process.env.ACCOUNTANT_EMAIL);
}

// --- Firebase Admin / GCP ---

export function getFirebaseProjectId() {
  return (
    trim(process.env.FIREBASE_PROJECT_ID) ||
    trim(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID)
  );
}

export function getFirebaseStorageBucket() {
  return (
    trim(process.env.FIREBASE_STORAGE_BUCKET) ||
    trim(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET)
  );
}

export function getFirebaseDatabaseUrl() {
  return (
    trim(process.env.FIREBASE_DATABASE_URL) ||
    trim(process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL)
  );
}

export function getFirebaseServiceAccountKeyJson() {
  return process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
}

export function getFirebaseClientEmail() {
  return trim(process.env.FIREBASE_CLIENT_EMAIL);
}

export function getFirebasePrivateKey() {
  return normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);
}

export function getFirestoreDatabaseId() {
  const id = trim(process.env.FIRESTORE_DATABASE_ID);
  if (!id || id === '(default)') {
    return '(default)';
  }
  return id;
}

export function getFirestoreEmulatorHost() {
  return trim(process.env.FIRESTORE_EMULATOR_HOST);
}

export function getFirebaseAuthEmulatorHost() {
  return trim(process.env.FIREBASE_AUTH_EMULATOR_HOST);
}

export function getFirebaseStorageEmulatorHost() {
  return trim(process.env.FIREBASE_STORAGE_EMULATOR_HOST);
}

export function isFirebaseEmulatorMode() {
  return Boolean(
    getFirestoreEmulatorHost() ||
      getFirebaseAuthEmulatorHost() ||
      getFirebaseStorageEmulatorHost(),
  );
}

export function getAppDataSource(): 'firestore' | 'dataconnect' {
  return trim(process.env.APP_DATA_SOURCE) === 'dataconnect' ? 'dataconnect' : 'firestore';
}

export function isFirebaseLocalAuthBypassEnabled() {
  // Hard fail-closed gate: the bypass grants a fixed authenticated identity,
  // so it must be impossible in production regardless of the env var.
  if (process.env.NODE_ENV === 'production') return false;
  return process.env.FIREBASE_LOCAL_AUTH_BYPASS === 'true';
}

/**
 * Whether the emulator-only "stale token" fallback identity may be used.
 * A token that fails verification must NEVER map to any identity in
 * production — only against a local Auth emulator in non-production runs.
 */
export function isAuthEmulatorFallbackAllowed() {
  if (process.env.NODE_ENV === 'production') return false;
  return Boolean(getFirebaseAuthEmulatorHost());
}

export function getFirebaseLocalDevUserId() {
  return trim(process.env.FIREBASE_LOCAL_DEV_USER_ID) || '';
}

export function hasGoogleApplicationDefaultCredentialsHint() {
  return Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      process.env.FIREBASE_CONFIG ||
      process.env.K_SERVICE ||
      process.env.FUNCTION_TARGET ||
      process.env.GOOGLE_CLOUD_PROJECT ||
      process.env.GCLOUD_PROJECT,
  );
}

// import 'server-only';

import {
  getFirebaseClientEmail,
  getFirebaseDatabaseUrl,
  getFirebasePrivateKey,
  getFirebaseProjectId,
  getFirebaseServiceAccountKeyJson,
  getFirebaseStorageBucket,
  getFirestoreDatabaseId,
  hasGoogleApplicationDefaultCredentialsHint,
  isFirebaseEmulatorMode,
} from '@/lib/env/server-app-hosting-env';
import {
  App,
  AppOptions,
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
} from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getAppCheck } from 'firebase-admin/app-check';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { ConnectorConfig, getDataConnect } from 'firebase-admin/data-connect';

type ServiceAccountConfig = {
  projectId?: string;
  clientEmail?: string;
  privateKey?: string;
};

let cachedServiceAccount: ServiceAccountConfig | null | undefined;
let serviceAccountError: string | null = null;

function normalizePrivateKey(value?: string | null) {
  return value?.replace(/\\n/g, '\n');
}

function readServiceAccountFromJson() {
  const raw = getFirebaseServiceAccountKeyJson();
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as ServiceAccountConfig;
    serviceAccountError = null;

    return {
      projectId: parsed.projectId || getFirebaseProjectId(),
      clientEmail: parsed.clientEmail,
      privateKey: normalizePrivateKey(parsed.privateKey),
    };
  } catch {
    serviceAccountError = 'FIREBASE_SERVICE_ACCOUNT_KEY is not valid JSON';
    return null;
  }
}

function readServiceAccountFromEnv() {
  const clientEmail = getFirebaseClientEmail();
  const privateKey = getFirebasePrivateKey();

  if (!clientEmail && !privateKey) {
    return null;
  }

  if (!clientEmail || !privateKey) {
    serviceAccountError = 'FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY must both be set';
    return null;
  }

  serviceAccountError = null;

  return {
    projectId: getFirebaseProjectId(),
    clientEmail,
    privateKey,
  };
}

function getFirebaseServiceAccount() {
  if (cachedServiceAccount !== undefined) {
    return cachedServiceAccount;
  }

  cachedServiceAccount = readServiceAccountFromJson() || readServiceAccountFromEnv();
  return cachedServiceAccount;
}

export function hasFirebaseAdminConfig() {
  return Boolean(
    getFirebaseServiceAccount() ||
      hasGoogleApplicationDefaultCredentialsHint() ||
      (isFirebaseEmulatorMode() && getFirebaseProjectId()),
  );
}

export function getFirebaseAdminConfigError() {
  getFirebaseServiceAccount();
  return serviceAccountError;
}

function buildFirebaseAdminOptions(): AppOptions | null {
  if (!hasFirebaseAdminConfig()) {
    return null;
  }

  const projectId = getFirebaseProjectId();
  const storageBucket = getFirebaseStorageBucket();
  const databaseURL = getFirebaseDatabaseUrl();
  const serviceAccount = getFirebaseServiceAccount();

  const options: AppOptions = {};

  if (serviceAccount) {
    options.credential = cert({
      projectId: serviceAccount.projectId,
      clientEmail: serviceAccount.clientEmail,
      privateKey: serviceAccount.privateKey,
    });
  } else if (hasGoogleApplicationDefaultCredentialsHint()) {
    options.credential = applicationDefault();
  }

  if (projectId) {
    options.projectId = projectId;
  }

  if (storageBucket) {
    options.storageBucket = storageBucket;
  }

  if (databaseURL) {
    options.databaseURL = databaseURL;
  }

  return options;
}

export function getFirebaseAdminApp(): App | null {
  const options = buildFirebaseAdminOptions();

  if (!options) {
    return null;
  }

  return getApps().length ? getApp() : initializeApp(options);
}

export function getFirebaseAdminAuth() {
  const app = getFirebaseAdminApp();
  return app ? getAuth(app) : null;
}

export function getFirebaseAdminAppCheck() {
  const app = getFirebaseAdminApp();
  return app ? getAppCheck(app) : null;
}

export function getFirebaseAdminFirestore() {
  const app = getFirebaseAdminApp();
  if (!app) {
    return null;
  }
  return getFirestore(app, getFirestoreDatabaseId());
}

export function requireFirestore() {
  const firestore = getFirebaseAdminFirestore();
  if (!firestore) {
    throw new Error('Firestore is not configured for this deployment.'); // pragma: allowlist secret
  }
  return firestore;
}

export function getFirebaseAdminStorage() {
  const app = getFirebaseAdminApp();
  return app ? getStorage(app) : null;
}

export function getFirebaseAdminDataConnect(connectorConfig?: ConnectorConfig) {
  const app = getFirebaseAdminApp();
  if (!app || !connectorConfig) {
    return null;
  }
  return getDataConnect(connectorConfig);
}

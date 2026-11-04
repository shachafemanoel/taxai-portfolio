import {
  getNextPublicFirebaseApiKey,
  getNextPublicFirebaseAppId,
  getNextPublicFirebaseAuthDomain,
  getNextPublicFirebaseMeasurementId,
  getNextPublicFirebaseMessagingSenderId,
  getNextPublicFirebaseProjectId,
  getNextPublicFirebaseStorageBucket,
} from '@/lib/env/public-firebase-env';

const requiredFirebaseClientKeys = [
  'apiKey',
  'authDomain',
  'projectId',
  'storageBucket',
  'messagingSenderId',
  'appId',
] as const;

function normalizeFirebaseAuthDomain(
  authDomain: string | undefined,
  projectId: string | undefined,
) {
  if (authDomain?.endsWith('.hosted.app') && projectId) {
    return `${projectId}.firebaseapp.com`;
  }

  return authDomain;
}

function readPublicFirebaseConfig() {
  const projectId = getNextPublicFirebaseProjectId();

  return {
    apiKey: getNextPublicFirebaseApiKey(),
    // Firebase Auth helper pages are hosted on firebaseapp.com unless you proxy/self-host them.
    authDomain: normalizeFirebaseAuthDomain(getNextPublicFirebaseAuthDomain(), projectId),
    projectId,
    storageBucket: getNextPublicFirebaseStorageBucket(),
    messagingSenderId: getNextPublicFirebaseMessagingSenderId(),
    appId: getNextPublicFirebaseAppId(),
    measurementId: getNextPublicFirebaseMeasurementId(),
  };
}

export function getMissingFirebaseClientKeys() {
  const publicFirebaseConfig = readPublicFirebaseConfig();
  return requiredFirebaseClientKeys.filter((key) => !publicFirebaseConfig[key]);
}

export function hasFirebaseClientConfig() {
  return getMissingFirebaseClientKeys().length === 0;
}

export function getFirebaseClientConfig() {
  const publicFirebaseConfig = readPublicFirebaseConfig();
  if (!hasFirebaseClientConfig()) {
    return null;
  }

  return {
    apiKey: publicFirebaseConfig.apiKey!,
    authDomain: publicFirebaseConfig.authDomain!,
    projectId: publicFirebaseConfig.projectId!,
    storageBucket: publicFirebaseConfig.storageBucket!,
    messagingSenderId: publicFirebaseConfig.messagingSenderId!,
    appId: publicFirebaseConfig.appId!,
    measurementId: publicFirebaseConfig.measurementId,
  };
}

export function isFirebaseAnalyticsConfigured() {
  const publicFirebaseConfig = readPublicFirebaseConfig();
  return hasFirebaseClientConfig() && Boolean(publicFirebaseConfig.measurementId);
}

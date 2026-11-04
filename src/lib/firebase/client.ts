import {
  getNextPublicFirebaseAppCheckDebugToken,
  getNextPublicFirebaseAppCheckSiteKey,
  getNextPublicFirebaseAuthEmulatorHost,
  getNextPublicFirebaseStorageEmulatorHost,
  shouldUseFirebaseClientEmulators,
} from '@/lib/env/public-firebase-env';
import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getStorage } from 'firebase/storage';
import type { AppCheck } from 'firebase/app-check';
import {
  getFirebaseClientConfig,
  hasFirebaseClientConfig,
  isFirebaseAnalyticsConfigured,
} from '@/lib/firebase/public-config';

let analyticsPromise: Promise<unknown | null> | null = null;
let appCheckPromise: Promise<AppCheck | null> | null = null;
let storageEmulatorConnected = false;

export function getFirebaseClientApp(): FirebaseApp | null {
  const config = getFirebaseClientConfig();

  if (!config) {
    return null;
  }

  return getApps().length ? getApp() : initializeApp(config);
}

export function getFirebaseClientAuth() {
  const app = getFirebaseClientApp();
  if (!app) return null;
  const auth = getAuth(app);
  const authEmulatorHost = getNextPublicFirebaseAuthEmulatorHost();
  if (shouldUseFirebaseClientEmulators() && typeof window !== 'undefined' && authEmulatorHost) {
    // Only connect if not already connected (Firebase SDK throws if tried twice)
    if (!(auth as any)._emulatorConfig) {
      const { connectAuthEmulator } = require('firebase/auth');
      const authEmulatorUrl = authEmulatorHost.startsWith('http')
        ? authEmulatorHost
        : `http://${authEmulatorHost}`;
      connectAuthEmulator(auth, authEmulatorUrl);
    }
  }
  return auth;
}

// Client-side Firestore access was removed deliberately: firestore.rules deny
// all client SDK access to accounting data, and every data path goes through
// the backend API. Do not reintroduce a getFirestore() accessor here.

export function getFirebaseClientStorage() {
  const app = getFirebaseClientApp();
  if (!app) return null;
  const storage = getStorage(app);
  const storageEmulatorHost = getNextPublicFirebaseStorageEmulatorHost();
  if (shouldUseFirebaseClientEmulators() && typeof window !== 'undefined' && storageEmulatorHost) {
    if (!storageEmulatorConnected) {
      const { connectStorageEmulator } = require('firebase/storage');
      const [host, portRaw] = storageEmulatorHost.split(':');
      const port = Number(portRaw);
      if (host && Number.isFinite(port)) {
        connectStorageEmulator(storage, host, port);
        storageEmulatorConnected = true;
      }
    }
  }
  return storage;
}

export async function getFirebaseAnalytics() {
  if (typeof window === 'undefined' || !isFirebaseAnalyticsConfigured()) {
    return null;
  }

  if (!analyticsPromise) {
    analyticsPromise = (async () => {
      const app = getFirebaseClientApp();
      if (!app) {
        return null;
      }

      const { getAnalytics, isSupported } = await import('firebase/analytics');
      return (await isSupported()) ? getAnalytics(app) : null;
    })().catch(() => null);
  }

  return analyticsPromise;
}

export async function getFirebaseAppCheck() {
  if (typeof window === 'undefined') {
    return null;
  }

  const app = getFirebaseClientApp();
  const siteKey = getNextPublicFirebaseAppCheckSiteKey();
  if (!app || !siteKey) {
    return null;
  }

  if (!appCheckPromise) {
    appCheckPromise = (async () => {
      const debugToken = getNextPublicFirebaseAppCheckDebugToken();
      if (debugToken) {
        (
          window as typeof window & {
            FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean;
          }
        ).FIREBASE_APPCHECK_DEBUG_TOKEN =
          debugToken === 'true' ? true : debugToken;
      }

      const { ReCaptchaEnterpriseProvider, initializeAppCheck } = await import(
        'firebase/app-check'
      );

      return initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(siteKey),
        isTokenAutoRefreshEnabled: true,
      });
    })().catch((error) => {
      console.error('[firebase] App Check initialization failed', error);
      return null;
    });
  }

  return appCheckPromise;
}

export { hasFirebaseClientConfig, isFirebaseAnalyticsConfigured };

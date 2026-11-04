'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { 
  User, 
  onIdTokenChanged,
  GoogleAuthProvider, 
  signInWithPopup, 
  signInWithRedirect,
  getRedirectResult,
  signInWithCustomToken as firebaseSignInWithCustomToken,
  signOut as firebaseSignOut,
  UserCredential
} from 'firebase/auth';
import { FIREBASE_ID_TOKEN_COOKIE } from '@/lib/auth/constants';
import { getFirebaseClientAuth } from '@/lib/firebase/client';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  isSyncing: boolean;
  signInWithGoogle: (useRedirect?: boolean) => Promise<UserCredential>;
  signInWithCustomToken: (token: string) => Promise<UserCredential>;
  initiateManualGoogleAuth: (callbackUrl?: string) => void;
  logout: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  isSyncing: false,
  signInWithGoogle: async () => { throw new Error('Auth not initialized'); },
  signInWithCustomToken: async () => { throw new Error('Auth not initialized'); },
  initiateManualGoogleAuth: () => {},
  logout: async () => { throw new Error('Auth not initialized'); },
  getIdToken: async () => null,
});

function setFirebaseIdTokenCookie(idToken: string | null) {
  if (typeof document === 'undefined') {
    return;
  }

  if (!idToken) {
    document.cookie = `${FIREBASE_ID_TOKEN_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
    return;
  }

  document.cookie = `${FIREBASE_ID_TOKEN_COOKIE}=${encodeURIComponent(idToken)}; Path=/; Max-Age=3300; SameSite=Lax`;
}

interface SyncOptions {
  idToken: string;
  refreshToken?: string;
  logout: () => Promise<void>;
}

async function syncWithBackend({ idToken, refreshToken, logout }: SyncOptions) {
  try {
    const res = await fetch('/api/auth/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${idToken}`,
      },
      body: JSON.stringify({ gmailRefreshToken: refreshToken }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data.code === 'STALE_EMULATOR_TOKEN') {
        console.warn('[FirebaseAuthProvider] Stale emulator token detected. Logging out...');
        await logout();
        return false;
      }
      console.warn('[FirebaseAuthProvider] Backend sync failed:', data.error || await res.text());
      return false;
    }
    return true;
  } catch (error) {
    console.error('[FirebaseAuthProvider] Error syncing with backend:', error);
    return false;
  }
}

export function FirebaseAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    const auth = getFirebaseClientAuth();
    if (!auth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onIdTokenChanged(auth, async (nextUser) => {
      console.log('[FirebaseAuthProvider] ID Token changed. User:', nextUser?.email);
      try {
        const idToken = nextUser ? await nextUser.getIdToken() : null;
        setFirebaseIdTokenCookie(idToken);
      } catch (error) {
        console.error('[FirebaseAuthProvider] Failed to update auth cookie:', error);
        setFirebaseIdTokenCookie(null);
      } finally {
        setUser(nextUser);
        setLoading(false);
      }
    });

    // Handle redirect result
    getRedirectResult(auth).then(async (result) => {
      if (result) {
        setIsSyncing(true);
        try {
          const idToken = await result.user.getIdToken();
          const credential = GoogleAuthProvider.credentialFromResult(result);
          // Force capture from both potential locations
          const googleRefreshToken = (credential as any)?.refreshToken || (result as any)._tokenResponse?.refreshToken;

          console.log('[FirebaseAuthProvider] Syncing redirect result with backend...');
          await syncWithBackend({
            idToken,
            refreshToken: googleRefreshToken,
            logout: async () => {
              await firebaseSignOut(auth);
              setFirebaseIdTokenCookie(null);
              setUser(null);
            }
          });
        } finally {
          setIsSyncing(false);
        }
      }
    }).catch(err => {
      console.error('[FirebaseAuthProvider] Redirect sign-in failed:', err);
    });

    // Initial sanity check for existing session
    const checkInitialSession = async () => {
      const currentUser = auth.currentUser;
      if (currentUser) {
        setIsSyncing(true);
        try {
          const idToken = await currentUser.getIdToken();
          console.log('[FirebaseAuthProvider] Validating initial session...');
          await syncWithBackend({
            idToken,
            logout: async () => {
              await firebaseSignOut(auth);
              setFirebaseIdTokenCookie(null);
              setUser(null);
            }
          });
        } finally {
          setIsSyncing(false);
        }
      }
    };

    checkInitialSession();

    return () => unsubscribe();
  }, []);

  const getIdToken = async (forceRefresh = false) => {
    if (!user) return null;
    return user.getIdToken(forceRefresh);
  };

  const signInWithGoogle = async (useRedirect = false) => {
    const auth = getFirebaseClientAuth();
    if (!auth) throw new Error('Firebase Auth not available');
    
    const provider = new GoogleAuthProvider();
    provider.addScope('https://www.googleapis.com/auth/gmail.readonly');
    provider.addScope('https://www.googleapis.com/auth/drive.file');
    provider.addScope('https://www.googleapis.com/auth/drive.readonly');
    provider.addScope('https://www.googleapis.com/auth/spreadsheets');
    
    provider.setCustomParameters({
      prompt: 'consent',
      access_type: 'offline',
    });

    if (useRedirect) {
      return signInWithRedirect(auth, provider).then(() => {
        // This will redirect away, so the return value doesn't matter much here
        return {} as UserCredential;
      });
    }

    const result = await signInWithPopup(auth, provider);
    setIsSyncing(true);
    
    try {
      // Sync to backend and store refresh token
      const idToken = await result.user.getIdToken();
      const credential = GoogleAuthProvider.credentialFromResult(result);
      // Force refresh token capture via credential or tokenResponse
      const googleRefreshToken = (credential as any)?.refreshToken || (result as any)._tokenResponse?.refreshToken;

      console.log('[FirebaseAuthProvider] Syncing popup result with backend...');
      await syncWithBackend({
        idToken,
        refreshToken: googleRefreshToken,
        logout: async () => {
          const auth = getFirebaseClientAuth();
          if (auth) await firebaseSignOut(auth);
          setFirebaseIdTokenCookie(null);
          setUser(null);
        }
      });
    } finally {
      setIsSyncing(false);
    }

    return result;
  };

  const signInWithCustomToken = async (token: string) => {
    const auth = getFirebaseClientAuth();
    if (!auth) throw new Error('Firebase Auth not available');
    
    setIsSyncing(true);
    try {
      console.log('[FirebaseAuthProvider] Signing in with custom token...');
      const result = await firebaseSignInWithCustomToken(auth, token);
      
      // Sync with backend to ensure profile data is up to date
      const idToken = await result.user.getIdToken();
      
      // Explicitly set cookie early to be safe
      setFirebaseIdTokenCookie(idToken);
      
      console.log('[FirebaseAuthProvider] Syncing custom token session with backend...');
      await syncWithBackend({
        idToken,
        logout: async () => {
          const auth = getFirebaseClientAuth();
          if (auth) await firebaseSignOut(auth);
          setFirebaseIdTokenCookie(null);
          setUser(null);
        }
      });
      
      return result;
    } catch (error) {
      console.error('[FirebaseAuthProvider] Custom token sign-in failed:', error);
      throw error;
    } finally {
      setIsSyncing(false);
    }
  };

  const initiateManualGoogleAuth = (callbackUrl?: string) => {
    const target = sanitizeManualGoogleAuthCallbackUrl(callbackUrl);
    const url = new URL('/api/auth/google', window.location.origin);
    url.searchParams.set('callbackUrl', target);
    window.location.href = url.toString();
  };

  const logout = async () => {
    const auth = getFirebaseClientAuth();
    if (auth) {
      await firebaseSignOut(auth);
    }
    setFirebaseIdTokenCookie(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, isSyncing, signInWithGoogle, signInWithCustomToken, initiateManualGoogleAuth, logout, getIdToken }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

function sanitizeManualGoogleAuthCallbackUrl(callbackUrl?: string) {
  const normalized = callbackUrl?.trim();
  if (!normalized || !normalized.startsWith('/') || normalized.startsWith('//')) {
    return '/dashboard';
  }
  return normalized;
}

'use client';

import React, { Suspense } from 'react';
import { useAuth } from '@/components/providers/FirebaseAuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { GoogleIcon } from '@/components/icons/google-icon';
import { useRouter, useSearchParams } from 'next/navigation';
import { Chrome, Lock, Zap } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-500 border-t-transparent" />
      </div>
    }>
      <LoginContent />
    </Suspense>
  );
}

function LoginContent() {
  const { initiateManualGoogleAuth, signInWithCustomToken, user, loading, isSyncing } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get('callbackUrl') || '/dashboard';
  const customToken = searchParams.get('token');
  const [isProcessingToken, setIsProcessingToken] = React.useState(false);

  // 1. Handle Custom Token Consumption
  React.useEffect(() => {
    if (customToken && !user && !loading && !isProcessingToken) {
      console.log('[LoginPage] Consuming custom token...');
      setIsProcessingToken(true);
      signInWithCustomToken(customToken)
        .then(() => {
          console.log('[LoginPage] Custom token sign-in successful');
          setIsProcessingToken(false);
        })
        .catch((err) => {
          console.error('[LoginPage] Failed to sign in with custom token:', err);
          setIsProcessingToken(false);
        });
    }
  }, [customToken, user, loading, isProcessingToken, signInWithCustomToken]);

  // 2. Handle Redirect when User is authenticated
  React.useEffect(() => {
    if (!loading && !isSyncing && user) {
      console.log('[LoginPage] User authenticated, redirecting to:', callbackUrl);
      router.push(callbackUrl);
    }
  }, [user, loading, isSyncing, router, callbackUrl]);

  const handleLogin = async () => {
    try {
      initiateManualGoogleAuth(callbackUrl);
    } catch (error) {
      console.error('Login failed:', error);
    }
  };

  if (loading || isProcessingToken || isSyncing || (user && !loading)) {
    // Show spinner if:
    // - Initial auth is still loading
    // - A custom token is being processed
    // - Backend synchronization is in progress
    // - User is authenticated and we're about to redirect
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-blue-500 border-t-transparent mb-4"></div>
        {(isSyncing || isProcessingToken || (user && !loading)) && (
          <div className="space-y-2 text-center px-4" dir="rtl">
            <p className="text-blue-400 font-medium animate-pulse">
              {isProcessingToken ? 'מאמת התחברות...' : 
               isSyncing ? 'מסנכרן הרשאות גישה...' : 
               'מעביר אותך לדשבורד...'}
            </p>
            <p className="text-slate-500 text-xs">אנא המתן רגע, אנחנו מכינים את הכל בשבילך</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 py-12 text-white" dir="rtl">
      {/* Background Decor */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-[10%] -left-[10%] w-[40%] h-[40%] bg-blue-600/10 blur-[120px] rounded-full" />
        <div className="absolute -bottom-[10%] -right-[10%] w-[40%] h-[40%] bg-indigo-600/10 blur-[120px] rounded-full" />
      </div>

      <div className="relative w-full max-w-md space-y-8">
        <div className="text-center space-y-2">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600/20 text-blue-400 mb-4 border border-blue-500/20">
            <Zap className="h-6 w-6 fill-current" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            ברוכים הבאים ל-Auto-Invoice
          </h1>
          <p className="text-slate-400">
            הפתרון החכם לניהול חשבונאי מבוסס AI
          </p>
        </div>

        <Card className="border-white/10 bg-white/5 backdrop-blur-xl shadow-2xl">
          <CardHeader className="space-y-1 pb-4">
            <CardTitle className="text-xl font-semibold text-center text-white">התחברות מאובטחת</CardTitle>
            <CardDescription className="text-center text-slate-400">
              התחבר באמצעות חשבון ה-Google שלך כדי להתחיל
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Button 
              onClick={handleLogin}
              variant="outline" 
              className="relative h-14 w-full border-white/10 bg-white/5 text-base font-medium transition-all hover:bg-white/10 hover:border-blue-500/50"
            >
              <span className="absolute left-4">
                <svg className="h-5 w-5" viewBox="0 0 24 24">
                  <path
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    fill="#4285F4"
                  />
                  <path
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    fill="#34A853"
                  />
                  <path
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    fill="#FBBC05"
                  />
                  <path
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.66l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 12-4.53z"
                    fill="#EA4335"
                  />
                  <path d="M1 1h22v22H1z" fill="none" />
                </svg>
              </span>
              התחבר עם Google
            </Button>

            <div className="mt-4 grid grid-cols-2 gap-4 text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <Lock className="h-3 w-3" />
                <span>מאובטח ב-256bit</span>
              </div>
              <div className="flex items-center gap-2">
                <Chrome className="h-3 w-3" />
                <span>מותאם לכל הדפדפנים</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <p className="px-8 text-center text-sm text-slate-500">
          בלחיצה על התחברות, הינך מסכים ל
          <a href="/terms" className="underline underline-offset-4 hover:text-blue-400">תנאי השימוש</a>
          {' '}ו-
          <a href="/privacy" className="underline underline-offset-4 hover:text-blue-400">מדיניות הפרטיות</a>
        </p>
      </div>
    </div>
  );
}

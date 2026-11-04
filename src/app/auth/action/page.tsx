'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  applyActionCode,
  verifyPasswordResetCode,
  confirmPasswordReset,
  checkActionCode,
} from 'firebase/auth';
import { getFirebaseClientAuth } from '@/lib/firebase/client';
import { Zap, CheckCircle, XCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Mode = 'verifyEmail' | 'resetPassword' | 'recoverEmail' | 'unknown';
type Status = 'loading' | 'ready' | 'success' | 'error';

function AuthActionContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const mode = (searchParams.get('mode') || 'unknown') as Mode;
  const oobCode = searchParams.get('oobCode') || '';
  const continueUrl = searchParams.get('continueUrl') || '/dashboard';

  const [status, setStatus] = useState<Status>('loading');
  const [errorMessage, setErrorMessage] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [email, setEmail] = useState('');

  useEffect(() => {
    if (!oobCode) {
      setStatus('error');
      setErrorMessage('קוד אימות חסר. הלינק לא תקין.');
      return;
    }

    const auth = getFirebaseClientAuth();
    if (!auth) {
      setStatus('error');
      setErrorMessage('Firebase Auth לא זמין.');
      return;
    }

    const handleAction = async () => {
      try {
        if (mode === 'verifyEmail') {
          await applyActionCode(auth, oobCode);
          setStatus('success');
          setTimeout(() => router.push(continueUrl), 3000);
        } else if (mode === 'recoverEmail') {
          await applyActionCode(auth, oobCode);
          setStatus('success');
          setTimeout(() => router.push('/login'), 3000);
        } else if (mode === 'resetPassword') {
          const emailFromCode = await verifyPasswordResetCode(auth, oobCode);
          setEmail(emailFromCode);
          setStatus('ready');
        } else {
          setStatus('error');
          setErrorMessage('פעולה לא מוכרת.');
        }
      } catch (err: any) {
        setStatus('error');
        setErrorMessage(getErrorMessage(err?.code));
      }
    };

    handleAction();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePasswordReset = async () => {
    if (!newPassword || newPassword.length < 6) {
      setErrorMessage('הסיסמה חייבת להיות לפחות 6 תווים.');
      return;
    }

    const auth = getFirebaseClientAuth();
    if (!auth) return;

    try {
      setStatus('loading');
      await confirmPasswordReset(auth, oobCode, newPassword);
      setStatus('success');
      setTimeout(() => router.push('/login'), 3000);
    } catch (err: any) {
      setStatus('error');
      setErrorMessage(getErrorMessage(err?.code));
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 py-12 text-white" dir="rtl">
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-[10%] -left-[10%] w-[40%] h-[40%] bg-blue-600/10 blur-[120px] rounded-full" />
        <div className="absolute -bottom-[10%] -right-[10%] w-[40%] h-[40%] bg-indigo-600/10 blur-[120px] rounded-full" />
      </div>

      <div className="relative w-full max-w-md space-y-8">
        {/* Logo */}
        <div className="text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600/20 text-blue-400 mb-4 border border-blue-500/20">
            <Zap className="h-6 w-6 fill-current" />
          </div>
        </div>

        {/* Loading */}
        {status === 'loading' && (
          <div className="text-center space-y-4">
            <Loader2 className="h-10 w-10 animate-spin mx-auto text-blue-400" />
            <p className="text-slate-400">מעבד את הבקשה...</p>
          </div>
        )}

        {/* Success */}
        {status === 'success' && (
          <div className="text-center space-y-4 bg-white/5 border border-white/10 rounded-2xl p-8">
            <CheckCircle className="h-12 w-12 text-green-400 mx-auto" />
            <h2 className="text-xl font-semibold text-white">
              {mode === 'verifyEmail' && 'האימייל אומת בהצלחה!'}
              {mode === 'resetPassword' && 'הסיסמה שונתה בהצלחה!'}
              {mode === 'recoverEmail' && 'האימייל שוחזר בהצלחה!'}
            </h2>
            <p className="text-slate-400 text-sm">מעביר אותך אוטומטית...</p>
          </div>
        )}

        {/* Error */}
        {status === 'error' && (
          <div className="text-center space-y-4 bg-white/5 border border-red-500/20 rounded-2xl p-8">
            <XCircle className="h-12 w-12 text-red-400 mx-auto" />
            <h2 className="text-xl font-semibold text-white">שגיאה</h2>
            <p className="text-slate-400 text-sm">{errorMessage}</p>
            <Button
              onClick={() => router.push('/login')}
              variant="outline"
              className="border-white/10 bg-white/5 hover:bg-white/10"
            >
              חזרה להתחברות
            </Button>
          </div>
        )}

        {/* Reset Password Form */}
        {status === 'ready' && mode === 'resetPassword' && (
          <div className="space-y-4 bg-white/5 border border-white/10 rounded-2xl p-8">
            <h2 className="text-xl font-semibold text-white text-center">איפוס סיסמה</h2>
            {email && (
              <p className="text-slate-400 text-sm text-center">
                משנה סיסמה עבור: <span className="text-blue-400">{email}</span>
              </p>
            )}
            {errorMessage && (
              <p className="text-red-400 text-sm text-center">{errorMessage}</p>
            )}
            <Input
              type="password"
              placeholder="סיסמה חדשה (לפחות 6 תווים)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="bg-white/5 border-white/10 text-white placeholder:text-slate-500"
              onKeyDown={(e) => e.key === 'Enter' && handlePasswordReset()}
            />
            <Button
              onClick={handlePasswordReset}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white"
            >
              שמור סיסמה חדשה
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AuthActionPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-500 border-t-transparent" />
      </div>
    }>
      <AuthActionContent />
    </Suspense>
  );
}

function getErrorMessage(code?: string): string {
  switch (code) {
    case 'auth/expired-action-code':
      return 'הלינק פג תוקף. בקש לינק חדש.';
    case 'auth/invalid-action-code':
      return 'הלינק לא תקין או כבר נוצל. בקש לינק חדש.';
    case 'auth/user-disabled':
      return 'המשתמש חסום. צור קשר עם התמיכה.';
    case 'auth/user-not-found':
      return 'המשתמש לא נמצא.';
    case 'auth/weak-password':
      return 'הסיסמה חלשה מדי. השתמש לפחות ב-6 תווים.';
    default:
      return 'שגיאה לא צפויה. נסה שוב או צור קשר עם התמיכה.';
  }
}

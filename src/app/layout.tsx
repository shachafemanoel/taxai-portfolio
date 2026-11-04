import '@/lib/fix-node-localstorage';
import type { Metadata } from "next";
import { FirebaseAppCheckProvider } from '@/components/providers/FirebaseAppCheckProvider';
import { FirebaseAnalyticsProvider } from '@/components/providers/FirebaseAnalyticsProvider';
import { FirebaseAuthProvider } from '@/components/providers/FirebaseAuthProvider';
import "./globals.css";

export const metadata: Metadata = {
  title: "Auto-Invoice AI",
  description: "מנהלים הוצאות, הכנסות ומע\"מ אוטומטית בלי להפוך לחשבונאים.",
  manifest: "/manifest.json",
  icons: {
    icon: '/favicon.ico',
    apple: '/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Auto-Invoice",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport = {
  themeColor: "#0f172a",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="he"
      dir="rtl"
      suppressHydrationWarning
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Heebo:wght@300;400;500;600;700;800&family=Noto+Serif+Hebrew:wght@400;600;700&family=IBM+Plex+Mono:wght@400;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-body antialiased" suppressHydrationWarning>
        <FirebaseAuthProvider>
          {children}
          <footer className="w-full text-center py-4 text-xs text-gray-500 border-t border-gray-800">
            <span>Auto-Invoice AI &copy; {new Date().getFullYear()}</span>
            {" · "}
            <a href="/privacy" className="underline hover:text-gray-300">Privacy Policy</a>
            {" · "}
            <a href="/terms" className="underline hover:text-gray-300">Terms of Service</a>
          </footer>
          <FirebaseAppCheckProvider />
          <FirebaseAnalyticsProvider />
        </FirebaseAuthProvider>
      </body>
    </html>
  );
}

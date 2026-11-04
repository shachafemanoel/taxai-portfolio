import type { NextConfig } from "next";
import withPWAInit from "@ducanh2912/next-pwa";
import path from "node:path";

const withPWA = withPWAInit({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  register: true,
});

/** NextAuth / Auth.js treats origins with a trailing slash as a different base URL. */
for (const key of ["AUTH_URL", "NEXTAUTH_URL", "NEXT_PUBLIC_APP_URL"] as const) {
  const v = process.env[key];
  if (v?.endsWith("/")) {
    process.env[key] = v.replace(/\/+$/, "");
  }
}

const nextConfig: NextConfig = {
  output: "standalone",
  devIndicators: false,
  outputFileTracingRoot: path.join(__dirname),
  eslint: {
    ignoreDuringBuilds: true,
  },
  /** Avoid webpack resolving optional OpenTelemetry/Jaeger paths inside Genkit when bundling API routes. */
  serverExternalPackages: [
    "genkit",
    "@genkit-ai/core",
    "@genkit-ai/ai",
    "@genkit-ai/compat-oai",
    "@opentelemetry/sdk-node",
  ],
  // Standard Next.js 15 configuration for standalone build
  images: {
    unoptimized: process.env.NODE_ENV === "production" ? false : true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
    ],
  },
};

export default withPWA(nextConfig);

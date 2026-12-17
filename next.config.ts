import type { NextConfig } from "next";

// Login Google lewat domain sendiri: halaman /__/auth/* diteruskan ke Firebase Hosting,
// jadi layar Google menampilkan domain toko, bukan <project>.firebaseapp.com.
// Pasangannya: NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = domain toko, dan
// https://<domain>/__/auth/handler terdaftar di OAuth client (Google Cloud → Credentials).
const FIREBASE_HOSTING = `https://${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}.firebaseapp.com`;

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: "/__/auth/:path*", destination: `${FIREBASE_HOSTING}/__/auth/:path*` },
      { source: "/__/firebase/:path*", destination: `${FIREBASE_HOSTING}/__/firebase/:path*` },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

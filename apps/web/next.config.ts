import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@repo/theory", "@repo/voicings", "@repo/db", "@repo/ui"],
  typescript: {
    ignoreBuildErrors: true,
  },
  experimental: {
    // Requests pass through the proxy, which buffers the body and cuts it off
    // at 10 MB by default. Original files are up to 50 MB, and one request
    // may carry up to 100 MB (ADR 0004, app/lib/files/http.ts), plus room
    // for the multipart framing so that check, not the proxy, answers.
    proxyClientMaxBodySize: "110mb",
  },
  async headers() {
    return [
      {
        // The service worker must never be served from the HTTP cache, or a
        // fix to it could take a day to reach installed apps.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
      {
        // The OAuth consent screen is the one page where a click grants a
        // third party access, so it must never be framed or cached, and it
        // must not leak the request context through a referrer.
        //
        // `same-origin`, not `no-referrer`: under `no-referrer` the browser
        // sends `Origin: null` on the consent form POST, and the decision
        // endpoint rightly refuses a null Origin.
        //
        // No `form-action`: browsers apply it to the redirect that follows the
        // consent POST as well, which would block the redirect to the client.
        source: "/oauth/consent",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; base-uri 'self'",
          },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;

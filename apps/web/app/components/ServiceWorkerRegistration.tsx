"use client";

import { useEffect } from "react";

/**
 * Registers /sw.js so Android can install Jazze as an app and show an offline
 * page instead of the browser's error screen. Only in production builds: in
 * development a service worker would serve stale chunks across hot reloads.
 */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .catch((error) =>
        console.warn("Service worker registration failed", error),
      );
  }, []);

  return null;
}

import type { MetadataRoute } from "next";

// Served at /manifest.webmanifest. Browsers fetch the manifest without
// cookies, so proxy.ts must let it through unauthenticated.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Jazze – akkorder, grep og substitusjoner",
    short_name: "Jazze",
    description:
      "Utforsk diatoniske akkorder, se grep på gitaren, og få substitusjonsforslag basert på funksjon og delte toner.",
    lang: "no",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    // Matches the default "Tynn Is" theme, so the splash screen and the
    // status bar blend into the app instead of flashing white.
    background_color: "#011315",
    theme_color: "#032b30",
    categories: ["music", "education"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    // Long-press on the home screen icon on Android.
    shortcuts: [
      {
        name: "Blekker",
        short_name: "Blekker",
        url: "/charts",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Progresjoner",
        short_name: "Progresjoner",
        url: "/progressions",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Capo",
        short_name: "Capo",
        url: "/capo",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
    ],
  };
}

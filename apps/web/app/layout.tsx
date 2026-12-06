import "@repo/ui/styles.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { cache } from "react";
import { Outfit } from "next/font/google";
import Image from "next/image";
import { prisma } from "@repo/db";
import { AuthProvider } from "./lib/auth-context";
import { auth } from "./lib/auth";
import {
  DEFAULT_USER_THEME,
  THEME_COLORS,
  getThemeRootClass,
  isUserTheme,
  type UserTheme,
} from "./lib/theme";
import { MobileTabBar, Navigation } from "./Navigation";
import { ServiceWorkerRegistration } from "./components/ServiceWorkerRegistration";

const outfit = Outfit({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Jazze | Akkorder, grep og substitusjoner",
  description:
    "Utforsk diatoniske akkorder, se grep/voicings på gitaren, og få substitusjonsforslag basert på funksjon og delte toner.",
  applicationName: "Jazze",
  appleWebApp: {
    capable: true,
    title: "Jazze",
    statusBarStyle: "black-translucent",
  },
  formatDetection: { telephone: false },
};

// Shared by generateViewport and the layout so the theme is read once per
// request.
const getUserTheme = cache(async (): Promise<UserTheme> => {
  const session = await auth();
  const storedTheme = session?.user?.id
    ? (
        await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { theme: true },
        })
      )?.theme
    : null;
  return storedTheme && isUserTheme(storedTheme)
    ? storedTheme
    : DEFAULT_USER_THEME;
});

export async function generateViewport(): Promise<Viewport> {
  const theme = await getUserTheme();
  return {
    width: "device-width",
    initialScale: 1,
    // Draw behind the Android status and gesture bars; the shell pads itself
    // with the safe-area insets.
    viewportFit: "cover",
    // The on-screen keyboard shrinks the layout instead of covering it, so
    // the scroll containers can bring the focused field into view.
    interactiveWidget: "resizes-content",
    themeColor: THEME_COLORS[theme],
    colorScheme: theme === "light" ? "light" : "dark",
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const theme = await getUserTheme();

  return (
    <html
      lang="no"
      className={getThemeRootClass(theme)}
      data-theme={theme}
      suppressHydrationWarning
    >
      <body
        className={`${outfit.className} bg-transparent text-foreground antialiased relative`}
      >
        {/* Background Image Layer */}
        <div className="fixed inset-0 -z-50 overflow-hidden">
          <Image
            src="/album-cover.webp"
            alt="Background"
            fill
            className="object-cover scale-110 blur-[8px] transition-opacity duration-300"
            style={{ opacity: "var(--app-background-image-opacity)" }}
            priority
          />
          <div
            className="absolute inset-0"
            style={{ background: "var(--app-background-overlay)" }}
          />
        </div>

        <ServiceWorkerRegistration />
        <AuthProvider initialTheme={theme}>
          <Navigation />
          <div className="relative min-h-0 flex-1 overflow-y-auto">
            {children}
          </div>
          <MobileTabBar />
        </AuthProvider>
      </body>
    </html>
  );
}

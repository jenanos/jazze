"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  AudioWaveform,
  Ellipsis,
  FileMusic,
  Guitar,
  ListMusic,
  LogOut,
  Music,
  Settings,
  Target,
  Users,
} from "lucide-react";
import { useAuth, ALL_PAGES, type PageId } from "./lib/auth-context";
import { Logo } from "./components/Logo";
import { MobileSheet } from "./components/MobileSheet";

type NavLink = { id: PageId | "capo"; label: string; path: string };

const PAGE_ICONS: Record<NavLink["id"], LucideIcon> = {
  chords: Music,
  progressions: ListMusic,
  charts: FileMusic,
  capo: Guitar,
  licks: AudioWaveform,
  practice: Target,
};

// The bottom bar holds this many pages; the rest go in the "Mer" sheet next
// to settings and logout.
const MAX_TABS = 4;

function useEnabledLinks(): NavLink[] {
  const { isPageEnabled } = useAuth();
  const links: NavLink[] = ALL_PAGES.filter((page) =>
    isPageEnabled(page.id),
  ).map((page) => ({ id: page.id, label: page.label, path: page.path }));
  // The capo page is a guitarist's view of the charts, so it comes with them.
  const chartsIndex = links.findIndex((page) => page.id === "charts");
  if (chartsIndex >= 0) {
    links.splice(chartsIndex + 1, 0, {
      id: "capo",
      label: "Capo",
      path: "/capo",
    });
  }
  return links;
}

function isActivePath(pathname: string, path: string) {
  if (path === "/") return pathname === "/";
  return pathname === path || pathname.startsWith(`${path}/`);
}

/** Top bar for tablets and desktops. Phones use {@link MobileTabBar}. */
export function Navigation() {
  const { user, isLoading, logout } = useAuth();
  const pathname = usePathname();
  const enabledLinks = useEnabledLinks();

  if (isLoading) {
    return (
      <nav className="hidden shrink-0 border-b border-white/10 bg-card/60 backdrop-blur-xl md:block">
        <div className="mx-auto flex w-full max-w-[1920px] items-center justify-between px-6 py-3">
          <span className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Logo size={28} />
            Jazze
          </span>
          <div className="h-4 w-16 animate-pulse rounded bg-muted" />
        </div>
      </nav>
    );
  }

  if (!user) return null;

  const isAdmin = user.role === "admin";
  const homeHref = enabledLinks[0]?.path ?? "/charts";

  const linkClass = (path: string) =>
    isActivePath(pathname, path)
      ? "text-primary underline underline-offset-4"
      : "text-muted-foreground hover:text-primary hover:underline";

  return (
    <nav className="relative z-40 hidden shrink-0 border-b border-white/10 bg-card/60 backdrop-blur-xl md:block">
      <div className="mx-auto flex w-full max-w-[1920px] items-center justify-between gap-2 px-6 py-3">
        <Link
          href={homeHref}
          className="flex min-w-0 items-center gap-2 truncate text-base font-semibold text-foreground"
        >
          <Logo size={28} className="shrink-0" />
          Jazze
        </Link>

        <div className="flex items-center gap-4 text-sm">
          {enabledLinks.map((page) => (
            <Link
              key={page.path}
              href={page.path}
              className={linkClass(page.path)}
            >
              {page.label}
            </Link>
          ))}
          {isAdmin && (
            <Link href="/admin/groups" className={linkClass("/admin")}>
              Grupper
            </Link>
          )}
          <Link href="/settings" className={linkClass("/settings")}>
            Innstillinger
          </Link>
          <button
            onClick={logout}
            className="ml-2 text-muted-foreground hover:text-destructive hover:underline"
            title={`Logget inn som ${user.name || user.email}`}
          >
            Logg ut
          </button>
        </div>
      </div>
    </nav>
  );
}

/**
 * Hides the tab bar while a text field has focus, so the on-screen keyboard
 * and the field get the whole screen.
 */
function useIsTyping() {
  const [isTyping, setIsTyping] = useState(false);

  useEffect(() => {
    const isTextField = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      if (target.isContentEditable || target.tagName === "TEXTAREA") {
        return true;
      }
      if (target.tagName !== "INPUT") return false;
      const type = (target as HTMLInputElement).type;
      return ![
        "checkbox",
        "radio",
        "button",
        "submit",
        "range",
        "color",
      ].includes(type);
    };
    const onFocusIn = (event: FocusEvent) =>
      setIsTyping(isTextField(event.target));
    const onFocusOut = () => setIsTyping(false);

    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  return isTyping;
}

/** App-style bottom navigation for phones. */
export function MobileTabBar() {
  const { user, isLoading, logout } = useAuth();
  const pathname = usePathname();
  const enabledLinks = useEnabledLinks();
  const isTyping = useIsTyping();
  const [isMoreOpen, setIsMoreOpen] = useState(false);

  // Close the sheet when a link inside it navigates.
  useEffect(() => {
    setIsMoreOpen(false);
  }, [pathname]);

  if (isLoading || !user || isTyping) return null;

  const isAdmin = user.role === "admin";
  const tabs = enabledLinks.slice(0, MAX_TABS);
  const overflow = enabledLinks.slice(MAX_TABS);
  const isMoreActive =
    overflow.some((link) => isActivePath(pathname, link.path)) ||
    isActivePath(pathname, "/settings") ||
    isActivePath(pathname, "/admin");

  const tabClass = (active: boolean) =>
    `flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium transition-colors ${
      active ? "text-primary" : "text-muted-foreground active:text-foreground"
    }`;
  const pillClass = (active: boolean) =>
    `flex h-7 w-14 items-center justify-center rounded-full transition-colors ${
      active ? "bg-primary/20" : ""
    }`;

  const sheetLinkClass = (active: boolean) =>
    `flex items-center gap-3 rounded-lg px-3 py-3 text-sm ${
      active ? "bg-primary/15 text-primary" : "text-foreground active:bg-muted"
    }`;

  return (
    <>
      <nav
        aria-label="Hovednavigasjon"
        className="relative z-40 shrink-0 border-t border-white/10 bg-card/70 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
      >
        <div className="flex items-stretch px-1">
          {tabs.map((link) => {
            const Icon = PAGE_ICONS[link.id];
            const active = isActivePath(pathname, link.path);
            return (
              <Link
                key={link.path}
                href={link.path}
                aria-current={active ? "page" : undefined}
                className={tabClass(active)}
              >
                <span className={pillClass(active)}>
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <span className="max-w-full truncate">{link.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setIsMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={isMoreOpen}
            className={tabClass(isMoreActive)}
          >
            <span className={pillClass(isMoreActive)}>
              <Ellipsis className="h-5 w-5" aria-hidden />
            </span>
            <span>Mer</span>
          </button>
        </div>
      </nav>

      <MobileSheet
        open={isMoreOpen}
        onOpenChange={setIsMoreOpen}
        title={
          <span className="flex items-center gap-2">
            <Logo size={22} />
            Jazze
          </span>
        }
        description={`Logget inn som ${user.name || user.email}`}
      >
        <div className="flex flex-col gap-1">
          {overflow.map((link) => {
            const Icon = PAGE_ICONS[link.id];
            return (
              <Link
                key={link.path}
                href={link.path}
                onClick={() => setIsMoreOpen(false)}
                className={sheetLinkClass(isActivePath(pathname, link.path))}
              >
                <Icon className="h-5 w-5" aria-hidden />
                {link.label}
              </Link>
            );
          })}
          {overflow.length > 0 && <hr className="my-1 border-border" />}
          {isAdmin && (
            <Link
              href="/admin/groups"
              onClick={() => setIsMoreOpen(false)}
              className={sheetLinkClass(isActivePath(pathname, "/admin"))}
            >
              <Users className="h-5 w-5" aria-hidden />
              Grupper
            </Link>
          )}
          <Link
            href="/settings"
            onClick={() => setIsMoreOpen(false)}
            className={sheetLinkClass(isActivePath(pathname, "/settings"))}
          >
            <Settings className="h-5 w-5" aria-hidden />
            Innstillinger
          </Link>
          <button
            type="button"
            onClick={() => {
              setIsMoreOpen(false);
              logout();
            }}
            className="flex items-center gap-3 rounded-lg px-3 py-3 text-left text-sm text-destructive active:bg-muted dark:text-red-300"
          >
            <LogOut className="h-5 w-5" aria-hidden />
            Logg ut
          </button>
        </div>
      </MobileSheet>
    </>
  );
}

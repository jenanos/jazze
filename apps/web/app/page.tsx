import { redirect } from "next/navigation";
import {
  getEffectiveEnabledPages,
  requireAuth,
  type PageId,
  type SessionUser,
} from "./lib/auth";
import { DiatonicChordsPage } from "./components/DiatonicChordsPage";

// Same order as the navigation (ALL_PAGES in auth-context).
const PAGE_PATHS: [PageId, string][] = [
  ["progressions", "/progressions"],
  ["charts", "/charts"],
  ["licks", "/licks"],
  ["practice", "/practice"],
];

export default async function Page() {
  const session = await requireAuth();
  const user = session.user as SessionUser;

  // "/" is the installed app's start URL, so a member without the chords
  // page lands on their first page rather than on the settings page.
  if (user.role !== "admin") {
    const enabledPages = await getEffectiveEnabledPages(user.id, user.role);
    if (!enabledPages.includes("chords")) {
      const first = PAGE_PATHS.find(([id]) => enabledPages.includes(id));
      redirect(first ? first[1] : "/settings");
    }
  }

  return <DiatonicChordsPage />;
}

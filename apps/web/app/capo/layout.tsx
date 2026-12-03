import { requirePageAccess } from "../lib/auth";

/**
 * The capo page is a guitarist's view of the songs on the charts page, so it
 * follows the same page access (and the same MCP songs scope).
 */
export default async function CapoLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageAccess("charts");
  return <>{children}</>;
}

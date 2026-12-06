import { describe, expect, it } from "vitest";

import { isPublicPathname } from "./proxy";

describe("isPublicPathname", () => {
  it("lets the PWA shell through without a session", () => {
    // Chrome fetches the manifest without cookies; a redirect to /login
    // would make the app uninstallable.
    expect(isPublicPathname("/manifest.webmanifest")).toBe(true);
    expect(isPublicPathname("/sw.js")).toBe(true);
    expect(isPublicPathname("/offline.html")).toBe(true);
  });

  it("matches the PWA paths exactly", () => {
    expect(isPublicPathname("/sw.js.map")).toBe(false);
    expect(isPublicPathname("/offline.html/charts")).toBe(false);
  });

  it("keeps app pages behind the login", () => {
    expect(isPublicPathname("/")).toBe(false);
    expect(isPublicPathname("/charts")).toBe(false);
    expect(isPublicPathname("/api/songs")).toBe(false);
  });

  it("lets upload links through: the token in the path is the credential", () => {
    expect(isPublicPathname("/api/upload-links/abc")).toBe(true);
    expect(isPublicPathname("/api/upload-linksx")).toBe(false);
    expect(isPublicPathname("/api/song-files/abc")).toBe(false);
    expect(isPublicPathname("/api/songs/abc/files")).toBe(false);
  });
});

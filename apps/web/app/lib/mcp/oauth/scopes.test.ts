import { describe, expect, it } from "vitest";

import {
  domainsForScopes,
  enabledScopes,
  expandEffectiveScopes,
  formatScopeParameter,
  hasScope,
  MCP_SCOPES,
  MCP_SCOPE_DESCRIPTIONS,
  parseScopeParameter,
  restrictToEnabledScopes,
} from "./scopes";

describe("parseScopeParameter", () => {
  it("parses, de-duplicates and sorts known scopes", () => {
    expect(parseScopeParameter("licks:read songs:read licks:read")).toEqual({
      scopes: ["songs:read", "licks:read"],
      unknown: [],
    });
  });

  it("reports unknown scopes instead of silently dropping them", () => {
    expect(parseScopeParameter("songs:read admin:all")).toEqual({
      scopes: ["songs:read"],
      unknown: ["admin:all"],
    });
  });

  it("treats a missing or empty parameter as no scopes", () => {
    expect(parseScopeParameter(null).scopes).toEqual([]);
    expect(parseScopeParameter("   ").scopes).toEqual([]);
  });
});

describe("expandEffectiveScopes", () => {
  it("lets a write scope read the same domain", () => {
    expect(expandEffectiveScopes(["licks:write"])).toEqual([
      "licks:read",
      "licks:write",
    ]);
  });

  it("does not leak across domains", () => {
    expect(hasScope(["licks:write"], "songs:read")).toBe(false);
    expect(hasScope(["songs:write"], "songs:read")).toBe(true);
    expect(hasScope(["songs:read"], "songs:write")).toBe(false);
  });
});

describe("domainsForScopes", () => {
  it("maps effective scopes to domains", () => {
    expect(domainsForScopes(["progressions:write", "songs:read"])).toEqual([
      "songs",
      "progressions",
    ]);
  });
});

describe("consent metadata", () => {
  it("describes every scope in Norwegian, not just the scope name", () => {
    for (const scope of MCP_SCOPES) {
      const description = MCP_SCOPE_DESCRIPTIONS[scope];
      expect(description.title.length).toBeGreaterThan(0);
      expect(description.description.length).toBeGreaterThan(20);
      expect(description.description).not.toContain(scope);
    }
  });
});

describe("formatScopeParameter", () => {
  it("produces a stable space-separated value", () => {
    expect(formatScopeParameter(["licks:read", "songs:read"])).toBe(
      "songs:read licks:read",
    );
  });
});

describe("write domain switch", () => {
  it("offers every read scope and only the switched-on write scopes", () => {
    expect(enabledScopes(["progressions"])).toEqual([
      "songs:read",
      "licks:read",
      "progressions:read",
      "progressions:write",
    ]);
  });

  it("drops write scopes of switched-off domains from a granted token", () => {
    expect(
      restrictToEnabledScopes(
        ["licks:read", "licks:write", "progressions:write"],
        ["progressions"],
      ),
    ).toEqual(["licks:read", "progressions:write"]);
  });
});

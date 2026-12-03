import { describe, expect, it } from "vitest";

import { createMcpUnavailableResponse, loadMcpConfig } from "./config";

const validEnvironment = {
  JAZZE_MCP_OAUTH_SIGNING_SECRET: "s".repeat(32),
  JAZZE_MCP_ISSUER: "https://jazze.jenanos.xyz",
};

describe("loadMcpConfig", () => {
  it("fails closed without required configuration", () => {
    expect(loadMcpConfig({})).toMatchObject({
      enabled: false,
      reason: "missing-or-invalid-configuration",
    });
  });

  it("derives the canonical resource and documented defaults", () => {
    expect(loadMcpConfig(validEnvironment)).toEqual({
      enabled: true,
      issuer: "https://jazze.jenanos.xyz",
      resource: "https://jazze.jenanos.xyz/api/mcp",
      signingSecret: "s".repeat(32),
      accessTokenTtlSeconds: 1800,
      refreshTokenTtlSeconds: 2592000,
      clockSkewSeconds: 30,
      writeDomains: [],
    });
  });

  it.each([
    ["", []],
    ["progressions", ["progressions"]],
    [" Licks , songs,licks", ["songs", "licks"]],
    ["all", ["songs", "licks", "progressions"]],
  ])("parses write domains %j", (value, expected) => {
    expect(
      loadMcpConfig({
        ...validEnvironment,
        JAZZE_MCP_WRITE_DOMAINS: value,
      }),
    ).toMatchObject({ enabled: true, writeDomains: expected });
  });

  it("treats an unknown write domain as invalid configuration, not as off", () => {
    expect(
      loadMcpConfig({
        ...validEnvironment,
        JAZZE_MCP_WRITE_DOMAINS: "songs,lickz",
      }),
    ).toMatchObject({
      enabled: false,
      reason: "missing-or-invalid-configuration",
    });
  });

  it.each([
    "https://jazze.jenanos.xyz/",
    "https://jazze.jenanos.xyz/path",
    "http://jazze.jenanos.xyz",
    "http://localhost:3000",
  ])("rejects a non-canonical issuer: %s", (issuer) => {
    expect(
      loadMcpConfig({
        ...validEnvironment,
        JAZZE_MCP_ISSUER: issuer,
      }),
    ).toMatchObject({ enabled: false });
  });

  it.each(["http://127.0.0.1:3000", "http://[::1]:3000"])(
    "allows an IP-literal loopback issuer for local development: %s",
    (issuer) => {
      expect(
        loadMcpConfig({
          ...validEnvironment,
          JAZZE_MCP_ISSUER: issuer,
        }),
      ).toMatchObject({ enabled: true });
    },
  );
});

describe("createMcpUnavailableResponse", () => {
  it("returns a non-cacheable 503 response", async () => {
    const response = createMcpUnavailableResponse();

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("retry-after")).toBe("60");
    await expect(response.json()).resolves.toMatchObject({
      error: "service_unavailable",
    });
  });
});

import {
  lickFeelSchema,
  lickTechniqueSchema,
  visibilitySchema,
} from "@repo/db";
import { MODES, SCALES, TONIC_OPTIONS } from "@repo/theory";
import { describe, expect, it } from "vitest";

import { LICK_FEELS, LICK_TECHNIQUES } from "./licks";
import { VISIBILITIES } from "./shared";
import { HARMONY_MODES, SCALE_IDS, TONICS } from "./theory";

/**
 * The tool schemas write their enums out literally so the published contract
 * does not change silently. These tests fail when the app's own lists drift.
 */
describe("tool enums match the app", () => {
  it("tonics", () => {
    expect([...TONICS]).toEqual(TONIC_OPTIONS);
  });

  it("harmony modes", () => {
    expect([...HARMONY_MODES].sort()).toEqual(Object.keys(MODES).sort());
  });

  it("scales", () => {
    expect([...SCALE_IDS].sort()).toEqual(SCALES.map((s) => s.id).sort());
  });

  it("lick techniques and feels", () => {
    expect([...LICK_TECHNIQUES]).toEqual(lickTechniqueSchema.options);
    expect([...LICK_FEELS]).toEqual(lickFeelSchema.options);
  });

  it("visibilities", () => {
    expect([...VISIBILITIES]).toEqual(visibilitySchema.options);
  });
});

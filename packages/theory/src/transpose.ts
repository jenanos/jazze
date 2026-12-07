import { parseChordSymbol } from "./chord_richness";
import { noteName } from "./utils";

/**
 * Transpose a single chord symbol by a given number of semitones.
 * Returns the transposed chord with Unicode accidentals (♭/♯) matching
 * the convention used in chord lines.
 */
export function transposeChord(
  chordSymbol: string,
  semitones: number,
  useFlats: boolean,
): string {
  const trimmed = chordSymbol.trim();
  if (!trimmed) return chordSymbol;

  // Normalise to 0–11
  const shift = ((semitones % 12) + 12) % 12;
  if (shift === 0) return chordSymbol;

  const parsed = parseChordSymbol(trimmed);
  if (!parsed) return chordSymbol; // Unparseable – return as-is

  // Transpose root
  const newRootPc = (parsed.rootPc + shift) % 12;
  const newRoot = toUnicode(noteName(newRootPc, useFlats));

  // Transpose slash bass if present
  let slashPart = "";
  if (parsed.slashBass && parsed.slashBassPc !== undefined) {
    const newBassPc = (parsed.slashBassPc + shift) % 12;
    slashPart = "/" + toUnicode(noteName(newBassPc, useFlats));
  }

  return newRoot + parsed.body + slashPart;
}

/**
 * Transpose every chord token in a chord line string.
 * Preserves separators (spaces, hyphens, pipes) exactly as they appear.
 */
export function transposeChordLine(
  line: string,
  semitones: number,
  useFlats: boolean,
): string {
  // Match chord tokens (same regex used elsewhere in the codebase)
  return line.replace(/[^|\s-]+/g, (token) =>
    transposeChord(token, semitones, useFlats),
  );
}

/** Convert ASCII accidentals to Unicode for display in chord lines. */
function toUnicode(note: string): string {
  return note.replace(/#/g, "♯").replace(/b/g, "♭");
}

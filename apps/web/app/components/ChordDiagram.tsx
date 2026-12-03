type Fret = number | "x";

type ChordDiagramProps = {
  /** Low E to high E; 0 is an open string (or the capo), "x" muted. */
  frets: readonly Fret[];
  /** Capo fret. Draws the top bar as a capo instead of the nut. */
  capo?: number;
  /** Highlight the shape as needing a barre. */
  tone?: "default" | "warning";
  className?: string;
  title?: string;
};

const STRINGS = 6;
const SHOWN_FRETS = 4;
const STRING_GAP = 14;
const FRET_GAP = 18;
const LEFT = 18;
const TOP = 22;
const WIDTH = LEFT + STRING_GAP * (STRINGS - 1) + 12;
const HEIGHT = TOP + FRET_GAP * SHOWN_FRETS + 8;

/**
 * A compact chord box: strings left to right from low E, frets top down.
 * Frets are relative to the capo, so an Em shape with capo 1 still draws as
 * an open Em with the capo in place of the nut.
 */
export function ChordDiagram({
  frets,
  capo = 0,
  tone = "default",
  className,
  title,
}: ChordDiagramProps) {
  const pressed = frets.filter(
    (fret): fret is number => typeof fret === "number" && fret > 0,
  );
  const highest = pressed.length > 0 ? Math.max(...pressed) : 0;
  const lowest = pressed.length > 0 ? Math.min(...pressed) : 0;
  const baseFret = highest <= SHOWN_FRETS ? 1 : lowest;
  const atNut = baseFret === 1;

  const x = (string: number) => LEFT + string * STRING_GAP;
  const y = (fret: number) => TOP + (fret - baseFret + 0.5) * FRET_GAP;

  const barre = findBarre(frets);
  const dotColor =
    tone === "warning" ? "fill-amber-500" : "fill-primary";

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className={className}
      role="img"
      aria-label={title ?? frets.join(" ")}
    >
      {title ? <title>{title}</title> : null}

      {/* Nut or capo */}
      {atNut ? (
        <rect
          x={LEFT - 3}
          y={TOP - 4}
          width={STRING_GAP * (STRINGS - 1) + 6}
          height={capo > 0 ? 5 : 3}
          rx={capo > 0 ? 2 : 0}
          className={capo > 0 ? "fill-accent" : "fill-foreground"}
        />
      ) : (
        <text
          x={2}
          y={TOP + FRET_GAP * 0.5 + 3}
          className="fill-muted-foreground"
          fontSize={9}
        >
          {baseFret}
        </text>
      )}

      {/* Frets */}
      {Array.from({ length: SHOWN_FRETS + 1 }, (_, index) => (
        <line
          key={`fret-${index}`}
          x1={LEFT}
          x2={x(STRINGS - 1)}
          y1={TOP + index * FRET_GAP}
          y2={TOP + index * FRET_GAP}
          className="stroke-muted-foreground/50"
          strokeWidth={1}
        />
      ))}

      {/* Strings */}
      {Array.from({ length: STRINGS }, (_, string) => (
        <line
          key={`string-${string}`}
          x1={x(string)}
          x2={x(string)}
          y1={TOP}
          y2={TOP + SHOWN_FRETS * FRET_GAP}
          className="stroke-muted-foreground/70"
          strokeWidth={1}
        />
      ))}

      {/* Open and muted markers */}
      {frets.map((fret, string) =>
        fret === "x" ? (
          <text
            key={`marker-${string}`}
            x={x(string)}
            y={TOP - 9}
            textAnchor="middle"
            fontSize={9}
            className="fill-muted-foreground"
          >
            ×
          </text>
        ) : fret === 0 ? (
          <circle
            key={`marker-${string}`}
            cx={x(string)}
            cy={TOP - 12}
            r={3}
            fill="none"
            strokeWidth={1.2}
            className="stroke-foreground"
          />
        ) : null,
      )}

      {barre ? (
        <rect
          x={x(barre.from) - 5}
          y={y(barre.fret) - 5}
          width={x(barre.to) - x(barre.from) + 10}
          height={10}
          rx={5}
          className={dotColor}
        />
      ) : null}

      {frets.map((fret, string) =>
        typeof fret === "number" && fret > 0 ? (
          <circle
            key={`dot-${string}`}
            cx={x(string)}
            cy={y(fret)}
            r={5}
            className={dotColor}
          />
        ) : null,
      )}
    </svg>
  );
}

/**
 * A barre is the lowest pressed fret held on two or more strings with no
 * open or muted string between them.
 */
function findBarre(frets: readonly Fret[]) {
  const pressed = frets.filter(
    (fret): fret is number => typeof fret === "number" && fret > 0,
  );
  if (pressed.length === 0) return null;
  const fret = Math.min(...pressed);
  const strings = frets
    .map((value, string) => (value === fret ? string : -1))
    .filter((string) => string >= 0);
  if (strings.length < 2) return null;
  const from = strings[0]!;
  const to = strings[strings.length - 1]!;
  for (let string = from; string <= to; string += 1) {
    const value = frets[string];
    if (typeof value !== "number" || value < fret) return null;
  }
  return { fret, from, to };
}

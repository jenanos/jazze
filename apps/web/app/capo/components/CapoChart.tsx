import { prettyChord, type CapoShape } from "@repo/voicings";

import { ChordDiagram } from "../../components/ChordDiagram";

export type Emphasis = "shape" | "original";

type ChartSection = {
  id: string;
  label: string;
  description?: string | null;
  chordLines: string[];
  notes?: string | null;
};

function isTimeSignature(token: string) {
  return /^\d+\/\d+$/.test(token);
}

const KIND_LABEL: Record<CapoShape["kind"], string> = {
  open: "Åpent",
  partial: "Liten barré",
  barre: "Barré",
};

/** One chord: the shape to play and the chord as written, one above the other. */
export function ChordPair({
  shape,
  written,
  emphasis,
  repeated = false,
}: {
  shape: CapoShape | undefined;
  written: string;
  emphasis: Emphasis;
  repeated?: boolean;
}) {
  const shapeName = shape ? prettyChord(shape.shape) : "?";
  const big = emphasis === "shape" ? shapeName : written;
  const small = emphasis === "shape" ? written : shapeName;
  const warning = shape?.kind === "barre";
  const hints = [
    shape?.simplified ? `forenklet fra ${prettyChord(shape.transposed)}` : null,
    shape?.droppedBass ? `bass ${prettyChord(shape.droppedBass)} droppet` : null,
  ].filter(Boolean);

  return (
    <div
      className={`flex min-w-[3.5rem] flex-col items-center justify-center rounded-lg bg-card px-2 py-1.5 shadow-sm ring-1 ${
        warning ? "ring-amber-500/70" : "ring-border/60"
      } ${repeated ? "opacity-40" : ""}`}
      title={[
        shape ? `${written} → ${shapeName} (${shape.name})` : written,
        ...hints,
      ].join(" · ")}
    >
      <span className="text-[11px] leading-tight text-muted-foreground">
        {small}
      </span>
      <span className="text-base font-bold leading-tight text-foreground">
        {big}
        {hints.length > 0 ? <sup className="ml-0.5 text-[10px] text-amber-500">*</sup> : null}
      </span>
    </div>
  );
}

export function ChartLines({
  lines,
  shapes,
  emphasis,
}: {
  lines: string[];
  shapes: Map<string, CapoShape>;
  emphasis: Emphasis;
}) {
  let previous: string | undefined;
  return (
    <div className="flex flex-col gap-2">
      {lines.map((line, lineIndex) => {
        const tokens = line.split(/[\s|-]+/).filter(Boolean);
        return (
          <div key={lineIndex} className="flex flex-wrap items-center gap-1.5">
            {tokens.map((token, tokenIndex) => {
              if (isTimeSignature(token)) {
                return (
                  <span
                    key={tokenIndex}
                    className="rounded bg-muted-foreground/10 px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground"
                  >
                    {token}
                  </span>
                );
              }
              const chord = token === "%" ? previous : token;
              const repeated = token === "%" || chord === previous;
              previous = chord;
              if (!chord) return null;
              return (
                <ChordPair
                  key={tokenIndex}
                  written={chord}
                  shape={shapes.get(chord)}
                  emphasis={emphasis}
                  repeated={repeated}
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export function SectionCards({
  sections,
  shapes,
  emphasis,
}: {
  sections: ChartSection[];
  shapes: Map<string, CapoShape>;
  emphasis: Emphasis;
}) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {sections.map((section) => (
        <section
          key={section.id}
          className="rounded-xl bg-muted/60 p-3 ring-1 ring-border/60"
        >
          <h3 className="mb-2 text-sm font-semibold text-foreground">
            {section.label}
            {section.description ? (
              <span className="ml-1.5 font-normal text-muted-foreground">
                {section.description}
              </span>
            ) : null}
          </h3>
          {section.chordLines.some((line) => line.trim()) ? (
            <ChartLines
              lines={section.chordLines}
              shapes={shapes}
              emphasis={emphasis}
            />
          ) : (
            <p className="text-xs text-muted-foreground">Ingen akkorder.</p>
          )}
          {section.notes ? (
            <p className="mt-2 text-xs text-muted-foreground whitespace-pre-line">
              {section.notes}
            </p>
          ) : null}
        </section>
      ))}
    </div>
  );
}

/** Every distinct shape in the song, with its diagram and the chord it stands for. */
export function ShapeGallery({
  shapes,
  capo,
}: {
  shapes: CapoShape[];
  capo: number;
}) {
  if (shapes.length === 0) return null;
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8">
      {shapes.map((shape) => (
        <figure
          key={shape.original}
          className={`flex flex-col items-center rounded-xl bg-card p-2 ring-1 ${
            shape.kind === "barre" ? "ring-amber-500/70" : "ring-border/60"
          }`}
        >
          <figcaption className="text-center leading-tight">
            <span className="block text-base font-bold text-foreground">
              {prettyChord(shape.shape)}
            </span>
            <span className="block text-[11px] text-muted-foreground">
              klinger som {shape.original}
            </span>
          </figcaption>
          <ChordDiagram
            frets={shape.frets}
            capo={capo}
            tone={shape.kind === "barre" ? "warning" : "default"}
            className="mt-1 h-auto w-full max-w-[7rem] text-foreground"
            title={`${prettyChord(shape.shape)}: ${shape.frets.join(" ")}`}
          />
          <span
            className={`mt-1 text-[10px] ${
              shape.kind === "barre" ? "text-amber-500" : "text-muted-foreground"
            }`}
          >
            {KIND_LABEL[shape.kind]}
            {shape.simplified ? " · forenklet" : ""}
            {shape.droppedBass ? ` · uten ${prettyChord(shape.droppedBass)} i bass` : ""}
          </span>
        </figure>
      ))}
    </div>
  );
}

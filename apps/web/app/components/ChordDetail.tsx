import type { DiatonicChord, SubstitutionSuggestion } from "@repo/theory";

import { Fretboard } from "./Fretboard";
import { SubstitutionPanel } from "./SubstitutionPanel";


type ChordDetailProps = {
  chord: DiatonicChord;
  substitutions: SubstitutionSuggestion[];
  useFlats: boolean;
  harmonyNotes: number[];
  overlayNotes: number[];
  outsideNotes: number[];
  showHarmony: boolean;
  showOverlay: boolean;
};

export function ChordDetail({
  chord,
  substitutions,
  useFlats,
  harmonyNotes,
  overlayNotes,
  outsideNotes,
  showHarmony,
  showOverlay,
}: ChordDetailProps) {


  return (
    <section className="space-y-4 md:space-y-6">
      <div className="rounded-xl border border-border bg-card px-4 py-3 md:p-6 shadow-sm">
        <div className="flex flex-row flex-wrap items-center justify-between gap-x-4 gap-y-2 md:gap-4">
          <div>
            <p className="hidden text-xs md:block md:text-sm uppercase tracking-wide text-muted-foreground">
              Akkorddetaljer
            </p>
            <h2 className="text-2xl md:text-3xl font-semibold text-foreground">
              {chord.symbol}
            </h2>
          </div>
          <div className="flex flex-wrap gap-4 md:gap-6 text-sm text-muted-foreground">
            <div>
              <p className="text-xs uppercase text-muted-foreground">Toner</p>
              <p className="font-semibold text-foreground">
                {chord.toneNames.join(" – ")}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase text-muted-foreground">Intervaller</p>
              <p className="font-semibold text-foreground">
                {chord.intervalNames.join(" – ")}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:gap-6 lg:grid-cols-[2fr,1fr]">
        <div className="space-y-4 md:space-y-6 min-w-0">
          <div>
            <h3 className="mb-2 md:mb-3 text-xs md:text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Gripebrett (0–12 bånd)
            </h3>
            <Fretboard
              chordTones={chord.tones}
              useFlats={useFlats}
              harmonyTones={harmonyNotes}
              overlayTones={overlayNotes}
              outsideTones={outsideNotes}
              showHarmony={showHarmony}
              showOverlay={showOverlay}
            />
          </div>

        </div>
        <div>
          <h3 className="mb-2 md:mb-3 text-xs md:text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Substitusjoner
          </h3>
          <SubstitutionPanel substitutions={substitutions} />
        </div>
      </div>
    </section>
  );
}

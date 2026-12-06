"use client";

import { useEffect, useMemo, useState } from "react";
import {
  buildDiatonicChords,
  DEFAULT_MODE,
  DEFAULT_TONIC,
  getScale,
  prefersFlats,
  SCALES,
  suggestSubstitutions,
  TONIC_OPTIONS,
  type ModeId,
} from "@repo/theory";
import { SlidersHorizontal } from "lucide-react";
import { ChordDetail } from "./ChordDetail";
import { DegreeTable } from "./DegreeTable";
import { MobileSheet } from "./MobileSheet";

export function DiatonicChordsPage() {
  // Harmony State
  const [tonic, setTonic] = useState(DEFAULT_TONIC);
  const [mode, setMode] = useState<ModeId>(DEFAULT_MODE);
  const [includeSevenths, setIncludeSevenths] = useState(false);

  // Overlay State
  const [overlayTonic, setOverlayTonic] = useState(DEFAULT_TONIC);
  const [syncOverlayTonic, setSyncOverlayTonic] = useState(true);
  const [overlayMode, setOverlayMode] = useState<ModeId>(DEFAULT_MODE);
  const [showOverlayScale, setShowOverlayScale] = useState(true);

  // Effect to sync overlay tonic
  useEffect(() => {
    if (syncOverlayTonic) {
      setOverlayTonic(tonic);
    }
  }, [tonic, syncOverlayTonic]);

  const chords = useMemo(
    () => buildDiatonicChords(tonic, mode, includeSevenths),
    [tonic, mode, includeSevenths],
  );

  // Computed Scale Data
  const harmonyScalePcs = useMemo(
    () => getScale(tonic, mode).pcs,
    [tonic, mode],
  );
  const activeOverlayTonic = syncOverlayTonic ? tonic : overlayTonic;
  const overlayScalePcs = useMemo(
    () => getScale(activeOverlayTonic, overlayMode).pcs,
    [activeOverlayTonic, overlayMode],
  );

  const outsideNotes = useMemo(() => {
    const harmonySet = new Set(harmonyScalePcs);
    return overlayScalePcs.filter((pc) => !harmonySet.has(pc));
  }, [harmonyScalePcs, overlayScalePcs]);

  const [selectedDegree, setSelectedDegree] = useState(1);
  const [isOptionsOpen, setIsOptionsOpen] = useState(false);

  useEffect(() => {
    setSelectedDegree(1);
  }, [tonic, mode, includeSevenths]);

  const selectedChord =
    chords.find((chord) => chord.degree === selectedDegree) ?? chords[0];

  const substitutionProfile: "triad" | "seventh" = includeSevenths
    ? "seventh"
    : "triad";

  const substitutions = selectedChord
    ? suggestSubstitutions({
        tonic,
        mode,
        chord: selectedChord,
        allChords: chords,
        profile: substitutionProfile,
      })
    : [];
  const useFlats = prefersFlats(tonic);
  const scaleInfo = SCALES.find((scale) => scale.id === mode);

  if (!selectedChord) return null;

  const harmonyControls = (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-xs">
      <div className="flex items-center gap-3">
        <span className="font-semibold uppercase tracking-wide text-muted-foreground">
          Toneart
        </span>
        <label className="flex cursor-pointer items-center gap-1.5 text-muted-foreground hover:text-foreground">
          <input
            checked={includeSevenths}
            className="accent-primary"
            onChange={(event) => setIncludeSevenths(event.target.checked)}
            type="checkbox"
          />
          <span>7-ere</span>
        </label>
      </div>
      <div className="flex items-center gap-2">
        <select
          className="rounded border border-border bg-background px-2 py-1 focus:border-primary focus:outline-none"
          onChange={(event) => setTonic(event.target.value)}
          value={tonic}
        >
          {TONIC_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <select
          className="rounded border border-border bg-background px-2 py-1 focus:border-primary focus:outline-none"
          onChange={(event) => {
            const newMode = event.target.value as ModeId;
            setMode(newMode);
            setOverlayMode(newMode);
          }}
          value={mode}
        >
          {SCALES.filter((s) => s.isHarmony).map((scale) => (
            <option key={scale.id} value={scale.id}>
              {scale.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  const overlayControls = (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-xs">
      <div className="flex items-center gap-3">
        <span className="font-semibold uppercase tracking-wide text-muted-foreground">
          Skala-overlay
        </span>
        <label
          className="flex cursor-pointer items-center gap-1"
          title="Vis skala på gripebrett"
        >
          <input
            type="checkbox"
            checked={showOverlayScale}
            onChange={(e) => setShowOverlayScale(e.target.checked)}
            className="accent-primary"
          />
          <span className="text-muted-foreground">Vis</span>
        </label>
        <label
          className="flex cursor-pointer items-center gap-1"
          title="Bruk samme tonika som harmoni"
        >
          <input
            type="checkbox"
            checked={syncOverlayTonic}
            onChange={(e) => setSyncOverlayTonic(e.target.checked)}
            className="accent-primary"
          />
          <span className="text-muted-foreground">Sync tonika</span>
        </label>
      </div>
      <div className="flex items-center gap-2">
        <select
          className="rounded border border-border bg-background px-2 py-1 focus:border-primary focus:outline-none disabled:opacity-50"
          onChange={(event) => {
            setOverlayTonic(event.target.value);
            setSyncOverlayTonic(false);
          }}
          value={syncOverlayTonic ? tonic : overlayTonic}
          disabled={syncOverlayTonic}
        >
          {TONIC_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <select
          className="rounded border border-border bg-background px-2 py-1 focus:border-primary focus:outline-none"
          onChange={(event) => setOverlayMode(event.target.value as ModeId)}
          value={overlayMode}
        >
          {SCALES.map((scale) => (
            <option key={scale.id} value={scale.id}>
              {scale.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  return (
    <main className="flex h-full flex-col overflow-hidden bg-background text-foreground">
      {/* Top Toolbar (tablet and desktop) */}
      <header className="hidden shrink-0 flex-col gap-3 border-b border-border bg-card px-3 py-3 shadow-sm md:flex md:px-6 md:py-4 md:flex-row md:items-center md:justify-between md:gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-lg md:text-xl font-bold leading-tight text-foreground">
            Diatoniske akkorder
          </h1>
          <p className="text-xs text-muted-foreground">
            Akkorder fra:{" "}
            <strong>
              {tonic} {scaleInfo?.name}
            </strong>
          </p>
        </div>

        <div className="flex flex-col gap-2 md:flex-row md:items-stretch md:gap-3">
          {harmonyControls}
          {overlayControls}
        </div>
      </header>

      {/* Phone toolbar: key on one row, the chords as chips below. Overlay
          options and tips live in a bottom sheet. */}
      <header className="shrink-0 space-y-2 border-b border-border bg-card px-3 pb-2 pt-2.5 shadow-sm md:hidden">
        <div className="flex items-center gap-2">
          <h1 className="sr-only">Diatoniske akkorder</h1>
          <select
            aria-label="Grunntone"
            className="h-10 rounded-lg border border-border bg-background px-2 text-sm font-semibold focus:border-primary focus:outline-none"
            onChange={(event) => setTonic(event.target.value)}
            value={tonic}
          >
            {TONIC_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <select
            aria-label="Modus"
            className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-sm focus:border-primary focus:outline-none"
            onChange={(event) => {
              const newMode = event.target.value as ModeId;
              setMode(newMode);
              setOverlayMode(newMode);
            }}
            value={mode}
          >
            {SCALES.filter((s) => s.isHarmony).map((scale) => (
              <option key={scale.id} value={scale.id}>
                {scale.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setIsOptionsOpen(true)}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-foreground active:bg-muted"
            aria-label="Visningsvalg"
          >
            <SlidersHorizontal className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div
          className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none]"
          role="tablist"
          aria-label="Akkorder i tonearten"
        >
          {chords.map((chord) => {
            const isActive = chord.degree === selectedChord.degree;
            return (
              <button
                key={`${chord.degree}-${chord.symbol}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelectedDegree(chord.degree)}
                className={`flex min-w-[3rem] flex-1 shrink-0 flex-col items-center rounded-lg border px-1.5 py-1 transition-colors ${
                  isActive
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground active:bg-muted"
                }`}
              >
                <span
                  className={`font-mono text-[10px] leading-tight ${isActive ? "text-primary-foreground/80" : "text-muted-foreground"}`}
                >
                  {chord.roman}
                </span>
                <span className="text-sm font-semibold leading-tight">
                  {chord.symbol}
                </span>
              </button>
            );
          })}
        </div>
      </header>

      <MobileSheet
        open={isOptionsOpen}
        onOpenChange={setIsOptionsOpen}
        title="Visning"
        description={`Akkorder fra ${tonic} ${scaleInfo?.name ?? ""}`}
      >
        <div className="space-y-3 text-sm [&_input[type=checkbox]]:h-4 [&_input[type=checkbox]]:w-4 [&_select]:h-10 [&_select]:min-w-0 [&_select]:flex-1 [&_select]:text-sm">
          <label className="flex items-center justify-between rounded-lg border border-border bg-muted px-3 py-3">
            <span>Vis firklanger (7-ere)</span>
            <input
              checked={includeSevenths}
              className="accent-primary"
              onChange={(event) => setIncludeSevenths(event.target.checked)}
              type="checkbox"
            />
          </label>
          {overlayControls}
          <TipsCard />
        </div>
      </MobileSheet>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        {/* Left Panel: Table & Tips */}
        <div className="hidden w-full flex-col border-b border-border bg-card/70 p-4 md:flex md:p-6 lg:w-1/3 lg:max-w-md lg:border-b-0 lg:border-r lg:overflow-y-auto">
          <div className="space-y-6">
            <section>
              <h2 className="mb-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                Oversikt
              </h2>
              <DegreeTable
                chords={chords}
                onSelect={setSelectedDegree}
                selectedDegree={selectedDegree}
              />
            </section>

            <TipsCard />
          </div>
        </div>

        {/* Right Panel: Detail View */}
        <div className="flex-1 bg-background p-3 md:p-6 lg:overflow-y-auto">
          <ChordDetail
            chord={selectedChord}
            substitutions={substitutions}
            useFlats={useFlats}
            harmonyNotes={harmonyScalePcs}
            overlayNotes={overlayScalePcs}
            outsideNotes={outsideNotes}
            showHarmony={false}
            showOverlay={showOverlayScale}
          />
        </div>
      </div>
    </main>
  );
}

function TipsCard() {
  return (
    <section className="rounded-xl border border-accent/40 bg-accent/15 p-4 text-sm text-accent-foreground">
      <h3 className="mb-2 font-semibold">Tips</h3>
      <ul className="list-disc space-y-1 pl-4 text-foreground/90">
        <li>Velg en akkord for detaljer.</li>
        <li>
          Prøv å endre <strong>Overlay</strong> til Blues eller Pentaton for å
          se sammenhenger på gripebrettet.
        </li>
        <li>Substitusjoner baseres på funksjon.</li>
      </ul>
    </section>
  );
}

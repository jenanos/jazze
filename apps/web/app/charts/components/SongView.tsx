"use client";

import { useState, useCallback, useEffect } from "react";
import { Song, Section, type ArrangementEntry } from "../data";
import type { ChartChordRef } from "./ChordDisplay";
import { Timeline } from "./Timeline";
import { SectionList } from "./SectionList";
import { SongFiles } from "./SongFiles";
import {
  suggestSubstitutions,
  buildDiatonicChords,
  getChordDegree,
  parseKey,
  TONIC_OPTIONS,
  SCALES,
  transposeSongSections,
  chartChordPositions,
  chartMeterProblems,
  emptyChart,
  replaceChartChord,
  DEFAULT_CHORD_RICHNESS_PROFILE,
  type SubstitutionSuggestion,
  type DiatonicChord,
  type ChordRichnessProfile,
  type ModeId,
} from "@repo/theory";
import {
  Check,
  ListOrdered,
  Pencil,
  Info,
  SlidersHorizontal,
} from "lucide-react";
import { SubstitutionPanel } from "../../components/SubstitutionPanel";
import { MobileSheet } from "../../components/MobileSheet";

interface SongViewProps {
  song: Song;
  /** Whether the current user may edit this song (mirrors server write rules). */
  canEdit?: boolean;
  onChange: (updatedSong: Song) => void;
  onBackToList?: () => void;
}

interface TimelineItem {
  id: string; // Unique ID for dnd
  sectionId: string;
  /** Applies to this play of the section only. */
  note?: string;
}

function toArrangement(items: TimelineItem[]): ArrangementEntry[] {
  return items.map((item) =>
    item.note ? { section: item.sectionId, note: item.note } : { section: item.sectionId },
  );
}

// Simple ID generator that works everywhere
function generateId() {
  return Math.random().toString(36).substring(2, 9);
}

const TIME_SIGNATURE_OPTIONS = ["2/4", "3/4", "4/4", "5/4", "6/4", "6/8", "7/8", "9/8", "12/8"];

const HARMONY_SCALES = SCALES.filter((s) => s.isHarmony);

export function SongView({
  song,
  canEdit = true,
  onChange,
  onBackToList,
}: SongViewProps) {
  // Initialize timeline items directly from song.arrangement.
  // Because "key={song.id}" is used in the parent, this component is
  // freshly mounted for each song, guaranteeing correct initialization.
  const [timelineItems, setTimelineItems] = useState<TimelineItem[]>(() =>
    song.arrangement.map((entry) => ({
      id: generateId(),
      sectionId: entry.section,
      note: entry.note,
    })),
  );

  const handleReorder = useCallback(
    (newItems: TimelineItem[]) => {
      setTimelineItems(newItems);
      // Sync back to song model
      onChange({
        ...song,
        arrangement: toArrangement(newItems),
      });
    },
    [song, onChange],
  );

  const updateSection = useCallback(
    (id: string, updates: Partial<Section>) => {
      const newSections = song.sections.map((s) =>
        s.id === id ? { ...s, ...updates } : s,
      );
      onChange({ ...song, sections: newSections });
    },
    [song, onChange],
  );

  const addSection = () => {
    const id = `section-${Date.now()}`;
    const newSection: Section = {
      id,
      label: "Vers", // Settes som default for å gi en nyttig start-state
      chart: emptyChart(),
    };
    const newSections = [...song.sections, newSection];
    // Ensure new sections go into arrangement automatically
    const newItem = { id: generateId(), sectionId: id };
    const newTimelineItems = [...timelineItems, newItem];

    setTimelineItems(newTimelineItems);
    onChange({
      ...song,
      sections: newSections,
      arrangement: [...song.arrangement, { section: id }],
    });
  };

  const deleteSection = (id: string) => {
    const newSections = song.sections.filter((s) => s.id !== id);
    // Remove all instances from arrangement
    const newArrangement = song.arrangement.filter(
      (entry) => entry.section !== id,
    );
    const newTimelineItems = timelineItems.filter(
      (item) => item.sectionId !== id,
    );

    setTimelineItems(newTimelineItems);
    onChange({ ...song, sections: newSections, arrangement: newArrangement });
  };

  const addToArrangement = (sectionId: string) => {
    const newItem = { id: generateId(), sectionId };
    const newItems = [...timelineItems, newItem];
    setTimelineItems(newItems);
    onChange({ ...song, arrangement: toArrangement(newItems) });
  };

  const updateArrangementNote = (itemId: string, note: string) => {
    const newItems = timelineItems.map((item) =>
      item.id === itemId ? { ...item, note: note || undefined } : item,
    );
    setTimelineItems(newItems);
    onChange({ ...song, arrangement: toArrangement(newItems) });
  };

  const updateTempo = (value: string) => {
    const tempo = Number.parseInt(value, 10);
    onChange({
      ...song,
      tempo: Number.isFinite(tempo) && tempo >= 20 && tempo <= 400 ? tempo : null,
    });
  };

  const updateTimeSignature = (value: string) => {
    // Chords past the new bar length could not be written and would be lost.
    for (const section of song.sections) {
      const problems = chartMeterProblems(section.chart, { timeSignature: value });
      if (problems.length > 0) {
        window.alert(
          `Kan ikke bytte til ${value}: «${section.label}» har takter som ikke passer (${problems[0]!.message}). Rett taktene først, eller gi dem egen taktart.`,
        );
        return;
      }
    }
    onChange({ ...song, timeSignature: value === "4/4" ? null : value });
  };

  const updateTitle = (newTitle: string) => {
    onChange({ ...song, title: newTitle });
  };

  const updateArtist = (newArtist: string) => {
    onChange({ ...song, artist: newArtist });
  };

  const handleKeyChange = useCallback(
    (newTonic: string, newMode: ModeId) => {
      const newKey = `${newTonic} ${newMode}`;
      if (!song.key) {
        onChange({ ...song, key: newKey });
        return;
      }
      const transposed = transposeSongSections(
        song.sections,
        song.key,
        newTonic,
        newMode,
      );
      onChange({ ...song, key: newKey, sections: transposed });
    },
    [song, onChange],
  );

  const [showUniqueSections, setShowUniqueSections] = useState(true);
  const [sectionLayoutMode, setSectionLayoutMode] = useState<
    "multi" | "single"
  >("multi");
  const [hideRepeats, setHideRepeats] = useState(false);
  const [showAsPercent, setShowAsPercent] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [richnessProfile, setRichnessProfile] = useState<ChordRichnessProfile>(
    DEFAULT_CHORD_RICHNESS_PROFILE,
  );
  const [showMobileTimeline, setShowMobileTimeline] = useState(false);
  const [showMobileSettings, setShowMobileSettings] = useState(false);
  const [isSubMdViewport, setIsSubMdViewport] = useState(false);
  // Phones open a song as a clean chart to play from; editing is one tap
  // away. Wider screens keep editing inline as before.
  const [isMobileEditing, setIsMobileEditing] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 767px)");
    const updateViewport = () => setIsSubMdViewport(mediaQuery.matches);

    updateViewport();
    mediaQuery.addEventListener("change", updateViewport);

    return () => mediaQuery.removeEventListener("change", updateViewport);
  }, []);

  const effectiveSectionLayoutMode = isSubMdViewport
    ? "single"
    : sectionLayoutMode;

  // Version history state
  const [showOriginal, setShowOriginal] = useState(false);
  const [originalSong, setOriginalSong] = useState<Song | null>(null);
  const [isLoadingOriginal, setIsLoadingOriginal] = useState(false);

  // Fetch original version when toggle is enabled
  useEffect(() => {
    if (showOriginal && !originalSong) {
      setIsLoadingOriginal(true);
      fetch(`/api/songs/${song.id}/original`)
        .then((res) => {
          if (!res.ok) throw new Error("Failed to fetch original");
          return res.json();
        })
        .then((data) => setOriginalSong(data))
        .catch((err) => console.error("Error fetching original:", err))
        .finally(() => setIsLoadingOriginal(false));
    }
  }, [showOriginal, originalSong, song.id]);

  // Use original or current song based on toggle
  const displaySong = showOriginal && originalSong ? originalSong : song;
  const isReadonly = showOriginal || !canEdit;
  const isEditable = !isReadonly && (!isSubMdViewport || isMobileEditing);

  // Filter unique sections based on label and chord lines content
  const visibleSections = showUniqueSections
    ? displaySong.sections.filter(
        (section, index, self) =>
          // Keep the first section that has this specific label + chord content combination
          index ===
          self.findIndex(
            (s) =>
              s.label === section.label &&
              JSON.stringify(s.chart) === JSON.stringify(section.chart),
          ),
      )
    : displaySong.sections;

  // --- SUBSTITUTION LOGIC ---
  type SelectedChordState = {
    symbol: string;
    sectionId: string;
    at: ChartChordRef;
    suggestions: SubstitutionSuggestion[];
  };
  const [selectedChord, setSelectedChord] = useState<SelectedChordState | null>(
    null,
  );

  const handleChordClick = useCallback(
    (
      chordSymbol: string,
      sectionId: string,
      at: ChartChordRef,
      degree?: string,
    ) => {
      const songKey = song.key;
      if (!songKey) return;

      const keyInfo = parseKey(songKey);
      if (!keyInfo) return;

      const { tonic, mode } = keyInfo;
      const diatonicChords = buildDiatonicChords(tonic, mode, true);

      const normalizeRomanBase = (roman: string) =>
        roman
          .replace(/(maj7|M7|°7|ø7|65|64|43|42|7|6)$/i, "")
          .replace(/[+°ø]/g, "");

      const resolveDiatonicChord = (
        symbol: string,
        romanHint?: string,
      ): DiatonicChord | undefined => {
        if (romanHint) {
          const direct = diatonicChords.find(
            (candidate) => candidate.roman === romanHint,
          );
          if (direct) return direct;

          const base = normalizeRomanBase(romanHint);
          const byBase = diatonicChords.find(
            (candidate) => normalizeRomanBase(candidate.roman) === base,
          );
          if (byBase) return byBase;
        }

        const inferredRoman = getChordDegree(symbol, songKey);
        if (inferredRoman) {
          const inferredDirect = diatonicChords.find(
            (candidate) => candidate.roman === inferredRoman,
          );
          if (inferredDirect) return inferredDirect;

          const inferredBase = normalizeRomanBase(inferredRoman);
          const inferredByBase = diatonicChords.find(
            (candidate) => normalizeRomanBase(candidate.roman) === inferredBase,
          );
          if (inferredByBase) return inferredByBase;
        }

        const upperStructure = symbol.split("/")[0] ?? symbol;
        return diatonicChords.find(
          (candidate) =>
            candidate.symbol === symbol ||
            candidate.symbol === upperStructure ||
            candidate.symbol.startsWith(upperStructure),
        );
      };

      const targetChord = resolveDiatonicChord(chordSymbol, degree);

      // The chord that follows in the section, for approach chords.
      const section = song.sections.find((s) => s.id === sectionId);
      const positions = section ? chartChordPositions(section.chart) : [];
      const index = positions.findIndex(
        (position) =>
          position.row === at.row &&
          position.bar === at.bar &&
          position.chord === at.chord,
      );
      const nextChordSymbol =
        index >= 0 ? positions[index + 1]?.symbol : undefined;
      const nextChord = nextChordSymbol
        ? resolveDiatonicChord(nextChordSymbol)
        : undefined;

      if (targetChord) {
        const suggestions = suggestSubstitutions({
          tonic,
          mode,
          chord: targetChord,
          allChords: diatonicChords,
          nextChord,
          sourceSymbol: chordSymbol,
          preserveBass: true,
          includeApproach: Boolean(nextChord),
          includeSpice: true,
          profile: richnessProfile,
        });
        setSelectedChord({
          symbol: chordSymbol,
          sectionId,
          at,
          suggestions,
        });
      } else {
        console.warn(
          "Kunne ikke finne akkord i kontekst:",
          chordSymbol,
          degree,
        );
        setSelectedChord({
          symbol: chordSymbol,
          sectionId,
          at,
          suggestions: [],
        });
      }
    },
    [song.key, song.sections, richnessProfile],
  );

  const handleApplySubstitution = useCallback(
    (substitution: SubstitutionSuggestion) => {
      if (!selectedChord) return;
      const { sectionId, at } = selectedChord;

      const section = song.sections.find((s) => s.id === sectionId);
      if (!section) return;

      updateSection(sectionId, {
        chart: replaceChartChord(
          section.chart,
          at,
          substitution.substituteSymbol,
        ),
      });
      setSelectedChord(null);
    },
    [selectedChord, song.sections, updateSection],
  );

  return (
    <div className="flex flex-col h-full overflow-hidden bg-background relative">
      {/* Modal / Overlay for Substitutions */}
      {selectedChord && !isSubMdViewport && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-card rounded-xl shadow-xl border border-border w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-border bg-muted">
              <h3 className="font-bold text-lg text-foreground">
                Substitusjoner for{" "}
                <span className="text-primary">{selectedChord.symbol}</span>
              </h3>
              <button
                onClick={() => setSelectedChord(null)}
                className="p-1 rounded-full hover:bg-muted/80 text-muted-foreground hover:text-foreground transition"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-6 w-6"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
            <div className="p-6 overflow-y-auto">
              <SubstitutionPanel
                substitutions={selectedChord.suggestions}
                onSelect={handleApplySubstitution}
              />
            </div>
          </div>
          {/* Backdrop click to close */}
          <div
            className="absolute inset-0 -z-10"
            onClick={() => setSelectedChord(null)}
          />
        </div>
      )}

      <MobileSheet
        open={Boolean(selectedChord) && isSubMdViewport}
        onOpenChange={(open) => {
          if (!open) setSelectedChord(null);
        }}
        title={
          <>
            Substitusjoner for{" "}
            <span className="text-primary">{selectedChord?.symbol}</span>
          </>
        }
        description="Trykk på et forslag for å bytte akkorden."
      >
        {selectedChord && (
          <SubstitutionPanel
            substitutions={selectedChord.suggestions}
            onSelect={handleApplySubstitution}
          />
        )}
      </MobileSheet>

      {/* Header */}
      <div className="border-b border-border bg-card px-4 py-3 md:px-6 md:py-4 flex-none relative z-10">
        <div className="flex flex-wrap items-center gap-2 md:gap-4">
          {/* Back button on mobile */}
          {onBackToList && (
            <button
              onClick={onBackToList}
              className="p-1.5 -ml-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors md:hidden"
              title="Tilbake til låtlisten"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="w-5 h-5"
              >
                <path
                  fillRule="evenodd"
                  d="M17 10a.75.75 0 0 1-.75.75H5.612l4.158 3.96a.75.75 0 1 1-1.04 1.08l-5.5-5.25a.75.75 0 0 1 0-1.08l5.5-5.25a.75.75 0 1 1 1.04 1.08L5.612 9.25H16.25A.75.75 0 0 1 17 10Z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          )}

          {!isEditable ? (
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:flex-wrap md:items-center md:gap-2">
              <span className="truncate text-lg font-bold leading-tight text-foreground md:text-2xl">
                {displaySong.title}
              </span>
              <span className="truncate text-sm font-medium text-muted-foreground">
                {[displaySong.artist, isSubMdViewport ? displaySong.key : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {isReadonly && (
                <span className="w-fit rounded-full border border-accent/40 bg-accent/20 px-2 py-0.5 text-[11px] text-accent-foreground md:py-1 md:text-xs">
                  {showOriginal
                    ? "Originalversjon (skrivebeskyttet)"
                    : "Kun lesetilgang"}
                </span>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
              <input
                className="text-lg md:text-2xl font-bold text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary rounded px-1 bg-transparent min-w-0 w-full md:w-auto"
                value={song.title}
                onChange={(e) => updateTitle(e.target.value)}
                placeholder="Låttittel"
              />
              <input
                className="text-sm font-medium text-muted-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary rounded px-1 bg-transparent min-w-0 w-full md:w-auto"
                value={song.artist || ""}
                onChange={(e) => updateArtist(e.target.value)}
                placeholder="Artist"
              />
            </div>
          )}

          {/* Mobile: compact icon buttons; panels open as bottom sheets */}
          <div className="-mr-1 flex shrink-0 items-center md:hidden">
            {!isReadonly && (
              <button
                onClick={() => setIsMobileEditing((v) => !v)}
                className={`inline-flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${isMobileEditing ? "bg-primary text-primary-foreground" : "text-muted-foreground active:bg-muted"}`}
                aria-pressed={isMobileEditing}
                aria-label={
                  isMobileEditing ? "Ferdig med å redigere" : "Rediger låt"
                }
              >
                {isMobileEditing ? (
                  <Check className="h-5 w-5" aria-hidden />
                ) : (
                  <Pencil className="h-5 w-5" aria-hidden />
                )}
              </button>
            )}
            <button
              onClick={() => setShowMobileTimeline(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg transition-colors text-muted-foreground active:bg-muted"
              aria-label="Vis arrangement"
            >
              <ListOrdered className="h-5 w-5" aria-hidden />
            </button>
            <button
              onClick={() => setShowMobileSettings(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg transition-colors text-muted-foreground active:bg-muted"
              aria-label="Visningsvalg"
            >
              <SlidersHorizontal className="h-5 w-5" aria-hidden />
            </button>
            {displaySong.notes && (
              <button
                onClick={() => setShowNotes(!showNotes)}
                className={`inline-flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${showNotes ? "bg-primary/20 text-primary" : "text-muted-foreground active:bg-muted"}`}
                aria-pressed={showNotes}
                aria-label={showNotes ? "Skjul låtnotater" : "Vis låtnotater"}
              >
                <Info className="h-5 w-5" aria-hidden />
              </button>
            )}
          </div>

          {/* Desktop: full controls row */}
          <div className="hidden md:flex ml-auto items-center gap-3">
            {/* Version Toggle */}
            <div className="flex items-center gap-1 bg-muted rounded-lg p-0.5">
              <button
                onClick={() => setShowOriginal(false)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  !showOriginal
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Nåværende
              </button>
              <button
                onClick={() => setShowOriginal(true)}
                disabled={isLoadingOriginal}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  showOriginal
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                } disabled:opacity-50`}
              >
                {isLoadingOriginal ? "Laster..." : "Opprinnelig"}
              </button>
            </div>

            {isReadonly ? (
              <span className="text-xs text-muted-foreground/60">
                {[
                  displaySong.key ? `Key: ${displaySong.key}` : "No key",
                  displaySong.tempo ? `♩=${displaySong.tempo}` : null,
                  displaySong.timeSignature,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            ) : (
              (() => {
                const parsed = song.key ? parseKey(song.key) : null;
                const currentTonic = parsed?.tonic ?? "C";
                const currentMode = parsed?.mode ?? "ionian";
                return (
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground/60">
                      Key:
                    </span>
                    <select
                      value={currentTonic}
                      onChange={(e) =>
                        handleKeyChange(e.target.value, currentMode)
                      }
                      className="rounded border border-border bg-background px-1.5 py-0.5 text-xs text-foreground focus:border-primary focus:outline-none"
                    >
                      {TONIC_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <select
                      value={currentMode}
                      onChange={(e) =>
                        handleKeyChange(currentTonic, e.target.value as ModeId)
                      }
                      className="rounded border border-border bg-background px-1.5 py-0.5 text-xs text-foreground focus:border-primary focus:outline-none"
                    >
                      {HARMONY_SCALES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <span className="ml-2 text-xs text-muted-foreground/60">
                      ♩=
                    </span>
                    <input
                      type="number"
                      min={20}
                      max={400}
                      // Remount when the tempo changes from outside (e.g. MCP).
                      key={song.tempo ?? "none"}
                      defaultValue={song.tempo ?? ""}
                      onBlur={(e) => updateTempo(e.target.value)}
                      className="w-14 rounded border border-border bg-background px-1.5 py-0.5 text-xs text-foreground focus:border-primary focus:outline-none"
                      placeholder="tempo"
                      aria-label="Tempo (slag i minuttet)"
                    />
                    <select
                      value={song.timeSignature ?? "4/4"}
                      onChange={(e) => updateTimeSignature(e.target.value)}
                      className="rounded border border-border bg-background px-1.5 py-0.5 text-xs text-foreground focus:border-primary focus:outline-none"
                      aria-label="Taktart"
                      title="Taktarten låten starter i. En takt kan endre den."
                    >
                      {[
                        ...new Set([
                          ...TIME_SIGNATURE_OPTIONS,
                          song.timeSignature ?? "4/4",
                        ]),
                      ].map((time) => (
                        <option key={time} value={time}>
                          {time}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })()
            )}

            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground/70">Profil</span>
              <select
                value={richnessProfile}
                onChange={(e) =>
                  setRichnessProfile(e.target.value as ChordRichnessProfile)
                }
                className="rounded border border-border bg-background px-2 py-1 text-xs text-foreground focus:border-primary focus:outline-none"
              >
                <option value="triad">Triad</option>
                <option value="seventh">Seventh</option>
                <option value="jazz">Jazz</option>
              </select>
            </div>

            {/* Info / Notes Toggle */}
            {displaySong.notes && (
              <button
                onClick={() => setShowNotes(!showNotes)}
                className={`p-1.5 rounded-full transition-colors ${showNotes ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-primary hover:bg-muted"}`}
                title={showNotes ? "Skjul låtnotater" : "Vis låtnotater"}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className="w-5 h-5"
                >
                  <path
                    fillRule="evenodd"
                    d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM8.94 6.94a.75.75 0 1 1-1.061-1.061 3 3 0 1 1 2.871 5.026v.345a.75.75 0 0 1-1.5 0v-.5c0-.72.57-1.172 1.081-1.287A1.5 1.5 0 1 0 8.94 6.94ZM10 15a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>
            )}
          </div>
        </div>

        {/* Expandable Notes Section */}
        {displaySong.notes && showNotes && (
          <div className="mt-4 text-sm text-muted-foreground bg-muted p-3 rounded-md border border-border animate-in fade-in slide-in-from-top-1 duration-200">
            <div className="font-medium text-foreground mb-1">Notater</div>
            {displaySong.notes}
          </div>
        )}
      </div>

      <MobileSheet
        open={showMobileSettings}
        onOpenChange={setShowMobileSettings}
        title="Visning"
      >
        <div className="flex flex-col gap-3 [&_select]:h-10 [&_select]:text-sm">
          <div className="flex flex-wrap items-center gap-3">
            {/* Version Toggle */}
            <div className="flex items-center gap-1 bg-muted rounded-lg p-0.5">
              <button
                onClick={() => setShowOriginal(false)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  !showOriginal
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Nåværende
              </button>
              <button
                onClick={() => setShowOriginal(true)}
                disabled={isLoadingOriginal}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  showOriginal
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                } disabled:opacity-50`}
              >
                {isLoadingOriginal ? "Laster..." : "Opprinnelig"}
              </button>
            </div>

            {isReadonly ? (
              <span className="text-xs text-muted-foreground/60">
                {displaySong.key ? `Key: ${displaySong.key}` : "No key"}
              </span>
            ) : (
              (() => {
                const parsed = song.key ? parseKey(song.key) : null;
                const currentTonic = parsed?.tonic ?? "C";
                const currentMode = parsed?.mode ?? "ionian";
                return (
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground/60">
                      Key:
                    </span>
                    <select
                      value={currentTonic}
                      onChange={(e) =>
                        handleKeyChange(e.target.value, currentMode)
                      }
                      className="rounded border border-border bg-background px-1.5 py-0.5 text-xs text-foreground focus:border-primary focus:outline-none"
                    >
                      {TONIC_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <select
                      value={currentMode}
                      onChange={(e) =>
                        handleKeyChange(currentTonic, e.target.value as ModeId)
                      }
                      className="rounded border border-border bg-background px-1.5 py-0.5 text-xs text-foreground focus:border-primary focus:outline-none"
                    >
                      {HARMONY_SCALES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })()
            )}

            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground/70">Profil</span>
              <select
                value={richnessProfile}
                onChange={(e) =>
                  setRichnessProfile(e.target.value as ChordRichnessProfile)
                }
                className="rounded border border-border bg-background px-2 py-1 text-xs text-foreground focus:border-primary focus:outline-none"
              >
                <option value="triad">Triad</option>
                <option value="seventh">Seventh</option>
                <option value="jazz">Jazz</option>
              </select>
            </div>
          </div>
          <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-muted text-sm">
            <label className="flex items-center justify-between gap-3 px-3 py-3">
              Vis unike seksjoner
              <input
                type="checkbox"
                checked={showUniqueSections}
                onChange={(e) => setShowUniqueSections(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
            </label>
            <label className="flex items-center justify-between gap-3 px-3 py-3">
              Skjul repeterende
              <input
                type="checkbox"
                checked={hideRepeats}
                onChange={(e) => setHideRepeats(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
            </label>
            <label className="flex items-center justify-between gap-3 px-3 py-3">
              Vis trinn som %
              <input
                type="checkbox"
                checked={showAsPercent}
                onChange={(e) => setShowAsPercent(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
            </label>
          </div>
        </div>
      </MobileSheet>

      <MobileSheet
        open={showMobileTimeline}
        onOpenChange={setShowMobileTimeline}
        title="Arrangement"
      >
        {/* Dragging a section must reorder it, not close the sheet. */}
        <div data-vaul-no-drag>
          <Timeline
            items={timelineItems}
            sections={song.sections}
            onReorder={handleReorder}
            onNoteChange={isReadonly ? undefined : updateArrangementNote}
            disabled={isReadonly}
          />
          {!isReadonly && (
            <div className="mt-4 pt-4 border-t border-border">
              <span className="text-xs font-medium text-muted-foreground block mb-2 uppercase tracking-wider">
                Legg til i arrangement
              </span>
              <div className="flex flex-wrap gap-2">
                {song.sections.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => addToArrangement(s.id)}
                    className="text-xs px-2 py-1.5 rounded bg-muted hover:bg-muted/80 text-foreground transition border border-border"
                  >
                    + {s.label}{s.description ? ` ${s.description}` : ""}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </MobileSheet>

      <div className="flex flex-1 overflow-hidden">
        {/* Main Content: Sections */}
        <div className="flex-1 overflow-y-auto p-3 md:p-6 bg-background">
          <div className="mx-auto w-full max-w-7xl space-y-4 md:space-y-6">
            <div className="hidden flex-wrap items-center justify-end gap-3 md:flex">
              <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showUniqueSections}
                  onChange={(e) => setShowUniqueSections(e.target.checked)}
                  className="rounded border-border text-primary focus:ring-primary"
                />
                Vis unike seksjoner
              </label>
              <button
                onClick={() => setHideRepeats(!hideRepeats)}
                className="flex items-center gap-1.5 text-sm text-muted-foreground cursor-pointer select-none hover:text-primary transition-colors"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 16 16"
                  fill="currentColor"
                  className="h-3.5 w-3.5"
                >
                  {hideRepeats ? (
                    <path d="M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />
                  ) : (
                    <path
                      fillRule="evenodd"
                      d="M3.28 2.22a.75.75 0 0 0-1.06 1.06l10.5 10.5a.75.75 0 1 0 1.06-1.06l-10.5-10.5Z"
                      clipRule="evenodd"
                    />
                  )}
                  <path d="M1.5 8c0-.7.27-1.37.58-1.9a9.17 9.17 0 0 1 1.64-2.07A8.26 8.26 0 0 1 8 2c1.66 0 3.12.56 4.28 2.03.5.64.96 1.3 1.31 1.87.3.53.41.93.41 1.1 0 .7-.27 1.37-.58 1.9a9.17 9.17 0 0 1-1.64 2.07A8.26 8.26 0 0 1 8 14c-1.66 0-3.12-.56-4.28-2.03a11.5 11.5 0 0 1-1.31-1.87A3.67 3.67 0 0 1 1.5 8Z" />
                </svg>
                {hideRepeats ? "Vis repeterende" : "Skjul repeterende"}
              </button>
              <label className="flex items-center gap-1.5 text-sm text-muted-foreground cursor-pointer select-none hover:text-primary transition-colors">
                <input
                  type="checkbox"
                  checked={showAsPercent}
                  onChange={() => setShowAsPercent(!showAsPercent)}
                  className="h-3.5 w-3.5 rounded border-border text-primary focus:ring-primary"
                />
                Vis som %
              </label>
              <label className="hidden md:flex items-center gap-2 text-sm text-muted-foreground">
                <span>Visning</span>
                <select
                  value={sectionLayoutMode}
                  onChange={(e) =>
                    setSectionLayoutMode(e.target.value as "multi" | "single")
                  }
                  className="rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground focus:border-primary focus:outline-none"
                >
                  <option value="multi">
                    Vis flere seksjoner på samme rad
                  </option>
                  <option value="single">Vis én seksjon per rad</option>
                </select>
              </label>
            </div>

            <SectionList
              sections={visibleSections}
              songKey={displaySong.key}
              timeSignature={displaySong.timeSignature}
              layoutMode={effectiveSectionLayoutMode}
              hideRepeats={hideRepeats}
              showAsPercent={showAsPercent}
              onUpdate={isEditable ? updateSection : undefined}
              onAdd={isEditable ? addSection : undefined}
              onDelete={isEditable ? deleteSection : undefined}
              onChordClick={isReadonly ? undefined : handleChordClick}
            />

            <SongFiles songId={song.id} canEdit={canEdit} />
          </div>
        </div>

        {/* Desktop Sidebar: Timeline */}
        <div className="hidden md:flex w-80 border-l border-border bg-card flex-col">
          <div className="p-4 flex-1 overflow-hidden flex flex-col">
            <Timeline
              items={timelineItems}
              sections={song.sections}
              onReorder={handleReorder}
              onNoteChange={isReadonly ? undefined : updateArrangementNote}
              disabled={isReadonly}
            />

            {!isReadonly && (
              <div className="mt-4 pt-4 border-t border-border overflow-y-auto flex-none max-h-[40%]">
                <span className="text-xs font-medium text-muted-foreground block mb-2 uppercase tracking-wider">
                  Legg til i arrangement
                </span>
                <div className="flex flex-wrap gap-2">
                  {song.sections.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => addToArrangement(s.id)}
                      className="text-xs px-2 py-1.5 rounded bg-muted hover:bg-muted/80 text-foreground transition border border-border"
                    >
                      + {s.label}{s.description ? ` ${s.description}` : ""}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

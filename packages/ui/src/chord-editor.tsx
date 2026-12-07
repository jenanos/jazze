
"use client";

import { useState, useMemo, useRef } from "react";
import {
    chartChords,
    formatChartText,
    getChordDegree,
    getNextChordSuggestionsFromSequence,
    mapChartChords,
    parseChartText,
    type Chart,
} from "@repo/theory";
import { Button } from "./ui/button";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { cn } from "./utils";

type SuggestionProfile = "triad" | "seventh" | "jazz";

interface ChordEditorProps {
    /** The section's bars; edited as bar notation (ADR 0003). */
    initialChart: Chart;
    songKey?: string;
    /** The song's time signature; the section starts in it. */
    timeSignature?: string | null;
    onSave: (chart: Chart) => void;
    onCancel: () => void;
}

const NOTATION_HELP = [
    ["| F | C |", "én akkord per takt"],
    ["| C G |", "deler takten likt"],
    ["| C . . G |", "ett tegn per slag"],
    ["|: … :| x3", "reprise, tre ganger"],
    ["| 1. C :| 2. G |", "volter"],
    ["| 3/4 F C F |", "taktartskifte"],
    ["%  N.C.", "gjenta takt, ingen akkord"],
    ['"rit."', "tekst over takten"],
] as const;

export function ChordEditor({ initialChart, songKey, timeSignature, onSave, onCancel }: ChordEditorProps) {
    const meter = timeSignature ?? undefined;
    const [chordText, setChordText] = useState(() =>
        formatChartText(initialChart, { timeSignature: meter }).join("\n"),
    );
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    // Current chord for suggestions (the one under cursor or last typed)
    const [currentChordContext, setCurrentChordContext] = useState<string | null>(null);
    const [selectedProfile, setSelectedProfile] = useState<SuggestionProfile | "auto">("auto");

    // Filter valid key for theory functions
    const validKey = songKey || "C Major"; // Default if missing

    const parsed = useMemo(
        () => parseChartText(chordText, { timeSignature: meter }),
        [chordText, meter],
    );

    const sequence = useMemo(() => (parsed.ok ? chartChords(parsed.chart) : []), [parsed]);

    const inferredProfile = useMemo<SuggestionProfile>(() => {
        const firstChord = sequence[0]?.toLowerCase() ?? "";
        if (firstChord.includes("7") || firstChord.includes("9") || firstChord.includes("11") || firstChord.includes("13")) {
            return "seventh";
        }
        return "triad";
    }, [sequence]);

    const activeProfile: SuggestionProfile = selectedProfile === "auto" ? inferredProfile : selectedProfile;

    const degreesText = useMemo(() => {
        if (!parsed.ok) return "";
        return formatChartText(
            mapChartChords(parsed.chart, (symbol) => getChordDegree(symbol, validKey) ?? "?"),
            { timeSignature: meter },
        ).join("\n");
    }, [parsed, validKey, meter]);

    // --- Cursor Tracking for Suggestions ---
    const handleCursorChange = () => {
        const textarea = textareaRef.current;
        if (!textarea) return;

        const { selectionStart, value } = textarea;
        // Find the "word" at the cursor
        // Look back for separator
        const textBefore = value.substring(0, selectionStart);

        // Simplified: Just suggest based on the Key directly (Palette)
        // AND maybe context if we could parse the previous chord.

        // Let's identify the *previous* chord token before cursor
        const tokens = textBefore.trim().split(/[\s|]+/).filter((token) => token !== "." && token !== "%");
        const lastToken = tokens[tokens.length - 1];
        if (lastToken) {
            setCurrentChordContext(lastToken);
        } else {
            setCurrentChordContext(null);
        }
    };

    const suggestions = useMemo(() => {
        const suggestionInput = sequence.length > 0
            ? sequence
            : (currentChordContext ? [currentChordContext] : []);

        return getNextChordSuggestionsFromSequence(suggestionInput, validKey, {
            profile: activeProfile,
        });
    }, [validKey, currentChordContext, sequence, activeProfile]);


    const insertChord = (chord: string) => {
        const textarea = textareaRef.current;
        if (!textarea) return;

        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const value = textarea.value;

        // Insert with a trailing space if needed
        const newText = value.substring(0, start) + chord + " " + value.substring(end);

        setChordText(newText);

        // Reset focus and move cursor
        setTimeout(() => {
            textarea.focus();
            textarea.selectionStart = start + chord.length + 1;
            textarea.selectionEnd = start + chord.length + 1;
            handleCursorChange();
        }, 0);
    };

    const handleSave = () => {
        if (!parsed.ok) return;
        onSave(parsed.chart);
    };

    return (
        <div className="flex flex-col gap-4 p-4 bg-card rounded-xl border border-border shadow-sm">

            {/* Suggestions Toolbar */}
            <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                        Forslag ({validKey})
                    </span>
                    <select
                        value={selectedProfile}
                        onChange={(e) => setSelectedProfile(e.target.value as SuggestionProfile | "auto")}
                        className="rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground"
                    >
                        <option value="auto">Auto ({inferredProfile})</option>
                        <option value="triad">Triad</option>
                        <option value="seventh">Seventh</option>
                        <option value="jazz">Jazz</option>
                    </select>
                </div>
                <div className="flex flex-wrap gap-2">
                    {suggestions.map((suggestion) => (
                        <div key={`${suggestion.roman}-${suggestion.chord}`} className="flex items-center gap-1">
                            <Button
                                onClick={() => insertChord(suggestion.chord)}
                                variant="secondary"
                                size="sm"
                            >
                                {suggestion.chord}
                            </Button>
                            {suggestion.variants?.[0] && (
                                <button
                                    type="button"
                                    onClick={() => insertChord(suggestion.variants![0]!)}
                                    className="rounded border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
                                    title="Variant"
                                >
                                    +{suggestion.variants[0]}
                                </button>
                            )}
                        </div>
                    ))}
                </div>
            </div>

            {/* Editor Area */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-2">
                    <Label htmlFor="chord-input">Takter</Label>
                    <Textarea
                        ref={textareaRef}
                        id="chord-input"
                        className={cn(
                            "h-48 font-mono resize-none",
                            "bg-background"
                        )}
                        value={chordText}
                        onChange={(e) => {
                            setChordText(e.target.value);
                            handleCursorChange();
                        }}
                        onKeyUp={handleCursorChange}
                        onClick={handleCursorChange}
                        placeholder={"| F | C | Gm | B♭maj7 |\n|: C | Gm | B♭maj7 | G :|"}
                        spellCheck={false}
                    />
                    {!parsed.ok && chordText.trim() && (
                        <ul className="text-xs text-destructive">
                            {parsed.errors.map((error) => (
                                <li key={`${error.row}-${error.message}`}>
                                    Rad {error.row + 1}: {error.message}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                        <Label>Trinn (Automatisk)</Label>
                        <span className="text-xs text-muted-foreground">Genereres automatisk</span>
                    </div>
                    <Textarea
                        readOnly
                        className={cn(
                            "h-48 font-mono resize-none",
                            "bg-muted text-muted-foreground cursor-not-allowed"
                        )}
                        value={degreesText}
                        placeholder="Trinn vises her..."
                    />
                </div>
            </div>

            <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer select-none font-medium">Taktnotasjon</summary>
                <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                    {NOTATION_HELP.map(([example, meaning]) => (
                        <div key={example} className="contents">
                            <dt className="font-mono text-foreground">{example}</dt>
                            <dd>{meaning}</dd>
                        </div>
                    ))}
                </dl>
            </details>

            {/* Footer Actions */}
            <div className="flex items-center justify-end gap-3 mt-2 border-t border-border pt-4">
                <Button variant="outline" onClick={onCancel}>
                    Avbryt
                </Button>
                <Button onClick={handleSave} disabled={!parsed.ok}>
                    Lagre
                </Button>
            </div>
        </div>
    );
}

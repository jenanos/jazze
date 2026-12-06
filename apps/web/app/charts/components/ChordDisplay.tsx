import { useMemo } from "react";
import {
    beatsInBar,
    DEFAULT_TIME_SIGNATURE,
    getChordDegree,
    NO_CHORD,
    type Chart,
    type ChartBar,
} from "@repo/theory";

export interface ChartChordRef {
    row: number;
    bar: number;
    chord: number;
}

interface ChordDisplayProps {
    chart: Chart;
    /** The song's key, for degrees under the chords. */
    songKey?: string;
    /** The song's time signature; a section starts in it. */
    timeSignature?: string | null;
    className?: string;
    onClick?: () => void;
    onChordClick?: (chord: string, at: ChartChordRef, degree?: string) => void;
    /** Bars with the same chords as the bar before are drawn empty. */
    hideRepeats?: boolean;
    /** Bars with the same chords as the bar before are drawn as %. */
    showAsPercent?: boolean;
}

type BarView = {
    bar: ChartBar;
    beats: number;
    /** Same chords as the bar before (written % or not). */
    repeated: boolean;
};

function sameChords(a: ChartBar | undefined, b: ChartBar) {
    if (!a || a.chords.length === 0 || a.chords.length !== b.chords.length) return false;
    return a.chords.every(
        (chord, index) => chord.symbol === b.chords[index]!.symbol && chord.beat === b.chords[index]!.beat,
    );
}

function beatColumn(beat: number, beats: number) {
    return Math.min(Math.max(1, Math.round(beat)), beats);
}

/**
 * One grid column per beat. A beat with a chord is at least as wide as the
 * chord, so chords never overlap; the rest share what is left.
 */
function beatColumns(bar: ChartBar, beats: number) {
    const starts = new Set(bar.chords.map((chord) => beatColumn(chord.beat, beats)));
    return Array.from({ length: beats }, (_, index) =>
        starts.has(index + 1) ? "minmax(max-content, 1fr)" : "minmax(0, 1fr)",
    ).join(" ");
}

/** A section's bars: one line per row on the sheet, chords placed on their beats. */
export function ChordDisplay({
    chart,
    songKey,
    timeSignature,
    className = "",
    onClick,
    onChordClick,
    hideRepeats,
    showAsPercent,
}: ChordDisplayProps) {
    const rows = useMemo(() => {
        let time = timeSignature || DEFAULT_TIME_SIGNATURE;
        let previous: ChartBar | undefined;
        return chart.rows.map((row) =>
            row.map((bar): BarView => {
                if (bar.time) time = bar.time;
                const view = { bar, beats: beatsInBar(time), repeated: bar.simile === true || sameChords(previous, bar) };
                previous = bar;
                return view;
            }),
        );
    }, [chart, timeSignature]);

    if (chart.rows.length === 0) {
        return (
            <div
                onClick={onClick}
                className={`min-h-[80px] w-full rounded-md border-2 border-dashed border-border bg-muted p-4 text-center text-sm text-muted-foreground hover:border-primary/60 hover:bg-muted/80 ${className}`}
            >
                Klikk for å legge til takter...
            </div>
        );
    }

    return (
        <div
            onClick={onClick}
            className={`flex flex-col gap-2 md:gap-3 md:rounded-md md:bg-muted md:p-3 cursor-pointer md:hover:bg-muted/80 md:ring-1 md:ring-border/60 ${className}`}
        >
            {rows.map((row, rowIndex) => (
                <div key={rowIndex} className="flex flex-wrap items-stretch gap-y-2">
                    {row.map((view, barIndex) => (
                        <Bar
                            key={barIndex}
                            view={view}
                            last={barIndex === row.length - 1}
                            songKey={songKey}
                            hideRepeats={hideRepeats}
                            showAsPercent={showAsPercent}
                            onChordClick={
                                onChordClick
                                    ? (symbol, chordIndex, degree) =>
                                          onChordClick(symbol, { row: rowIndex, bar: barIndex, chord: chordIndex }, degree)
                                    : undefined
                            }
                        />
                    ))}
                </div>
            ))}
        </div>
    );
}

function Bar({
    view,
    last,
    songKey,
    hideRepeats,
    showAsPercent,
    onChordClick,
}: {
    view: BarView;
    last: boolean;
    songKey?: string;
    hideRepeats?: boolean;
    showAsPercent?: boolean;
    onChordClick?: (symbol: string, chordIndex: number, degree?: string) => void;
}) {
    const { bar, beats, repeated } = view;
    const asPercent = repeated && (showAsPercent || bar.simile) && !hideRepeats;
    const hidden = repeated && hideRepeats;

    return (
        <div
            className={`relative flex min-w-[4.5rem] flex-1 basis-[4.5rem] flex-col border-l-2 border-foreground/25 pl-1.5 pr-1 ${
                last ? "border-r-2" : ""
            } ${bar.repeatStart ? "border-l-4 border-l-foreground/60" : ""} ${bar.repeatEnd ? "border-r-4 border-r-foreground/60" : ""}`}
            title={bar.text}
        >
            {/* Over the bar: volta, time signature, text */}
            <div className="flex min-h-[1.1rem] items-center gap-1 text-[10px] leading-tight text-muted-foreground">
                {bar.ending !== undefined && (
                    <span className="rounded-sm border-l border-t border-foreground/40 px-1 font-semibold text-foreground/70">
                        {bar.ending}.
                    </span>
                )}
                {bar.time && (
                    <span className="rounded bg-muted-foreground/10 px-1 font-bold" title={`Taktart: ${bar.time}`}>
                        {bar.time}
                    </span>
                )}
                {bar.text && <span className="truncate italic">{bar.text}</span>}
            </div>

            <div className="flex min-h-[2.75rem] items-center">
                {bar.repeatStart && <span className="mr-1 text-xs font-bold text-foreground/60">:</span>}
                {asPercent ? (
                    <span className="w-full text-center text-lg font-bold text-muted-foreground">%</span>
                ) : hidden ? (
                    <span className="w-full" />
                ) : (
                    <div
                        className="grid w-full items-center gap-x-1"
                        style={{ gridTemplateColumns: beatColumns(bar, beats) }}
                    >
                        {bar.chords.map((chord, chordIndex) => {
                            const isNoChord = chord.symbol === NO_CHORD;
                            const degree = !isNoChord && songKey ? (getChordDegree(chord.symbol, songKey) ?? undefined) : undefined;
                            const start = beatColumn(chord.beat, beats);
                            return (
                                <button
                                    key={chordIndex}
                                    type="button"
                                    disabled={isNoChord || !onChordClick}
                                    onClick={(event) => {
                                        if (!onChordClick || isNoChord) return;
                                        event.stopPropagation();
                                        onChordClick(chord.symbol, chordIndex, degree);
                                    }}
                                    style={{ gridColumn: start }}
                                    className={`flex min-w-0 flex-col items-start rounded px-0.5 text-left ${
                                        onChordClick && !isNoChord ? "cursor-pointer hover:bg-primary/10" : "cursor-default"
                                    } ${repeated ? "opacity-50" : ""}`}
                                >
                                    <span className="whitespace-nowrap text-sm font-bold text-foreground md:text-base">
                                        {chord.symbol}
                                    </span>
                                    {degree && !repeated && (
                                        <span className="text-[10px] font-medium text-primary md:text-xs">{degree}</span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                )}
                {bar.repeatEnd && <span className="ml-1 text-xs font-bold text-foreground/60">:</span>}
            </div>
            {bar.repeatEnd && bar.repeatTimes && (
                <span className="absolute -top-0.5 right-1 text-[10px] font-semibold text-foreground/70">
                    x{bar.repeatTimes}
                </span>
            )}
        </div>
    );
}

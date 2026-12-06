import type { CapoOption } from "@repo/voicings";

type CapoPickerProps = {
  options: CapoOption[];
  selected: number;
  recommended: number;
  saved: number | null;
  onSelect: (capo: number) => void;
};

/**
 * One button per capo fret, with how much of the song is open there. The
 * recommended fret is marked, and so is the one saved on the song.
 */
export function CapoPicker({
  options,
  selected,
  recommended,
  saved,
  onSelect,
}: CapoPickerProps) {
  return (
    <div
      className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:px-0 sm:pb-0"
      role="radiogroup"
      aria-label="Capo"
    >
      {options.map((option) => {
        const isSelected = option.capo === selected;
        const percent = Math.round(option.openShare * 100);
        return (
          <button
            key={option.capo}
            type="button"
            role="radio"
            aria-checked={isSelected}
            onClick={() => onSelect(option.capo)}
            className={`flex min-w-[3.75rem] shrink-0 flex-col items-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] ring-1 transition sm:min-w-[4.5rem] sm:px-3 sm:py-2 sm:text-xs ${
              isSelected
                ? "bg-primary text-primary-foreground ring-primary"
                : "bg-card text-foreground ring-border/60 hover:ring-primary/60"
            }`}
            title={`${option.openCount} akkorder uten barré, ${option.barreCount} med barré`}
          >
            <span className="text-[11px] uppercase tracking-wide opacity-80">
              {option.capo === 0 ? "Uten" : "Capo"}
            </span>
            <span className="text-lg font-bold leading-none">
              {option.capo === 0 ? "–" : option.capo}
            </span>
            <span
              className={
                isSelected
                  ? ""
                  : percent === 100
                    ? "font-semibold text-foreground"
                    : "text-muted-foreground"
              }
            >
              {percent}%<span className="hidden sm:inline"> åpent</span>
            </span>
            <span className="flex h-4 items-center gap-1">
              {option.capo === recommended ? (
                <span
                  className={`rounded px-1 text-[10px] font-semibold ${
                    isSelected ? "bg-primary-foreground/20" : "bg-foreground/15 text-foreground"
                  }`}
                >
                  Best
                </span>
              ) : null}
              {option.capo === saved ? (
                <span
                  className={`rounded px-1 text-[10px] font-semibold ${
                    isSelected ? "bg-primary-foreground/20" : "bg-foreground/10 text-muted-foreground"
                  }`}
                >
                  Lagret
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}


import { useState } from "react";
import type { SubstitutionSuggestion } from "@repo/theory";

type SubstitutionPanelProps = {
  substitutions: SubstitutionSuggestion[];
  onSelect?: (substitution: SubstitutionSuggestion) => void;
};

const CATEGORIES = {
  basic: "Basic",
  spice: "Spice",
  approach: "Approach",
} as const;

type CategoryKey = keyof typeof CATEGORIES;

export function SubstitutionPanel({ substitutions, onSelect }: SubstitutionPanelProps) {
  const [filters, setFilters] = useState<CategoryKey[]>([
    "basic", "spice", "approach"
  ]);

  const toggleFilter = (key: CategoryKey) => {
    setFilters((prev) =>
      prev.includes(key)
        ? prev.filter((k) => k !== key)
        : [...prev, key]
    );
  };

  const filtered = substitutions.filter((s) => filters.includes(s.category));

  const topScoreByCategory = substitutions.reduce<Record<string, number>>((acc, s) => {
    acc[s.category] = Math.max(acc[s.category] ?? -Infinity, s.score);
    return acc;
  }, {});

  if (substitutions.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card p-4 text-sm text-muted-foreground">
        Ingen forslag funnet for denne akkorden/kontekst.
      </div>
    );
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        {(Object.entries(CATEGORIES) as [CategoryKey, string][]).map(([key, label]) => {
          const isActive = filters.includes(key);
          return (
            <button
              key={key}
              onClick={() => toggleFilter(key)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors border ${isActive
                ? "bg-primary/20 text-primary border-primary/40"
                : "bg-muted text-muted-foreground border-border hover:bg-muted/80"
                }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* List */}
      <div className="grid grid-cols-1 gap-2 sm:gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.length === 0 ? (
          <p className="col-span-full text-sm text-muted-foreground">Ingen resultater med valgte filtre.</p>
        ) : (
          filtered.map((item, idx) => (
            <button
              className="flex flex-col justify-between rounded-xl border border-border bg-card p-3 sm:p-4 text-sm text-foreground shadow-sm transition-all hover:border-primary/40 hover:bg-muted text-left"
              key={`${item.substituteSymbol}-${idx}`}
              onClick={() => onSelect?.(item)}
            >
              <div className="w-full">
                <div className="flex items-center justify-between mb-1 gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-bold text-lg text-primary">
                      {item.substituteSymbol}
                    </span>
                    {item.roman && (
                      <span className="text-xs font-mono text-muted-foreground">
                        {item.roman}
                      </span>
                    )}
                    <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground capitalize">
                      {CATEGORIES[item.category] || item.category}
                    </span>
                    {item.requiresContext && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full border border-border text-muted-foreground">
                        Context
                      </span>
                    )}
                  </div>
                  {item.score === topScoreByCategory[item.category] && (
                    <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-accent/30 text-accent-foreground">Anbefalt</span>
                  )}
                </div>

                <div className="flex flex-col gap-1 text-muted-foreground mt-2">
                  <p>{item.reason}</p>
                  {item.variants && item.variants.length > 0 && (
                    <p className="text-xs">
                      Varianter: {item.variants.map((variant) => variant.symbol).join(" · ")}
                    </p>
                  )}
                </div>
              </div>

              {item.sharedTones !== undefined && (
                <p className="mt-3 text-xs text-muted-foreground">
                  {item.sharedTones} felles ton{item.sharedTones !== 1 && "er"}
                </p>
              )}
            </button>
          ))
        )}
      </div>
    </div>
  );
}

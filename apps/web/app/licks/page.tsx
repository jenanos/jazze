"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import {
  SCALES,
  TONIC_OPTIONS,
  lickDataToAlphaTex,
  parseKey,
  transposeLickData,
  validateLickData,
  type ModeId,
} from "@repo/theory";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { useAuth } from "../lib/auth-context";
import { AlphaTabPreview } from "./components/AlphaTabPreview";
import { type LickCreateData, type LickResponse } from "./components/types";

type Lick = LickResponse;

const HARMONY_SCALES = SCALES.filter((scale) => scale.isHarmony);

function formatApiError(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object") return fallback;

  const error =
    "error" in body && typeof body.error === "string" ? body.error : fallback;
  const issues =
    "issues" in body && Array.isArray(body.issues) ? body.issues : [];

  if (issues.length === 0) return error;

  const details = issues
    .map((issue) => {
      if (!issue || typeof issue !== "object") return null;
      const message =
        "message" in issue && typeof issue.message === "string"
          ? issue.message
          : null;
      const path =
        "path" in issue && Array.isArray(issue.path)
          ? issue.path.join(".")
          : "";

      if (!message) return null;
      return path ? `${path}: ${message}` : message;
    })
    .filter((detail): detail is string => Boolean(detail));

  return details.length > 0 ? `${error}: ${details.join("; ")}` : error;
}

function createExampleLick(): LickCreateData {
  return {
    title: "A minor pentatonic idea",
    key: "A aeolian",
    description: "Eksempel-lick som kan erstattes etter import.",
    tags: ["pentatonic"],
    tuning: "EADGBE",
    visibility: "private",
    data: {
      version: 1,
      meter: "4/4",
      feel: "straight",
      events: [
        { bar: 1, beat: 1, duration: "8", string: 1, fret: 5 },
        {
          bar: 1,
          beat: 1.5,
          duration: "8",
          string: 1,
          fret: 8,
          technique: "pull",
          toFret: 5,
        },
        { bar: 1, beat: 2, duration: "8", string: 2, fret: 8 },
        { bar: 1, beat: 2.5, duration: "8", string: 2, fret: 5 },
      ],
    },
  };
}

export default function LicksPage() {
  const { user } = useAuth();
  const [licks, setLicks] = useState<Lick[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Phones show the list or one lick, like the charts page.
  const [showMobileDetail, setShowMobileDetail] = useState(false);
  const [search, setSearch] = useState("");
  const [targetTonic, setTargetTonic] = useState("A");
  const [targetMode, setTargetMode] = useState<ModeId>("aeolian");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchData() {
      try {
        const licksRes = await fetch("/api/licks");
        if (!licksRes.ok) throw new Error("Kunne ikke hente licks.");

        const licksData = (await licksRes.json()) as Lick[];
        const selectedFromUrl = new URLSearchParams(window.location.search).get(
          "selected",
        );
        setLicks(licksData);
        setSelectedId(
          (current) =>
            current ??
            licksData.find((lick) => lick.id === selectedFromUrl)?.id ??
            licksData[0]?.id ??
            null,
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Ukjent feil.");
      } finally {
        setIsLoading(false);
      }
    }

    fetchData();
  }, []);

  const filteredLicks = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return licks;

    return licks.filter((lick) =>
      [lick.title, lick.key ?? "", lick.description ?? "", ...lick.tags]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [licks, search]);

  const selectedLick =
    licks.find((lick) => lick.id === selectedId) ?? filteredLicks[0] ?? null;

  useEffect(() => {
    if (!selectedLick?.key) return;
    const parsed = parseKey(selectedLick.key);
    if (!parsed) return;
    setTargetTonic(parsed.tonic);
    setTargetMode(parsed.mode);
  }, [selectedLick?.id, selectedLick?.key]);

  const targetKey = `${targetTonic} ${targetMode}`;
  const sourceKey = selectedLick?.key || targetKey;

  const transposed = useMemo(() => {
    if (!selectedLick) return null;
    return transposeLickData(selectedLick.data, sourceKey, targetKey);
  }, [selectedLick, sourceKey, targetKey]);

  const validationWarnings = useMemo(
    () => (selectedLick ? validateLickData(selectedLick.data) : []),
    [selectedLick],
  );

  const alphaTex = useMemo(() => {
    if (!selectedLick || !transposed) return "";
    return lickDataToAlphaTex(transposed.data, {
      title: selectedLick.title,
      subtitle: targetKey,
    });
  }, [selectedLick, targetKey, transposed]);

  const handleCreateLick = async (data: LickCreateData) => {
    const response = await fetch("/api/licks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(formatApiError(body, "Kunne ikke lagre lick."));
    }

    const created = (await response.json()) as Lick;
    setLicks((current) => [created, ...current]);
    setSelectedId(created.id);
    setShowMobileDetail(true);
  };

  const handleCreateExample = async () => {
    try {
      await handleCreateLick(createExampleLick());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Kunne ikke opprette eksempel.",
      );
    }
  };

  const handleDelete = async (lick: Lick) => {
    if (!window.confirm(`Slett "${lick.title}"?`)) return;

    const response = await fetch(`/api/licks/${lick.id}`, { method: "DELETE" });
    if (!response.ok) {
      setError("Kunne ikke slette lick.");
      return;
    }

    setLicks((current) => {
      const next = current.filter((item) => item.id !== lick.id);
      setSelectedId(next[0]?.id ?? null);
      return next;
    });
    setShowMobileDetail(false);
  };

  const canDelete =
    selectedLick &&
    (user?.role === "admin" || selectedLick.userId === user?.id);
  const canEdit = canDelete;

  if (isLoading) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary/30 border-t-primary" />
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-background md:flex-row">
      <aside
        className={`${showMobileDetail ? "hidden" : "flex"} min-h-0 w-full flex-1 flex-col bg-card/50 md:flex md:w-80 md:flex-none md:border-r md:border-border`}
      >
        <div className="space-y-3 border-b border-border p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-semibold text-foreground">Licks</h1>
              <p className="text-xs text-muted-foreground">
                Favoritter som kan transponeres.
              </p>
            </div>
            <Button asChild size="sm">
              <Link href="/licks/new">Legg til</Link>
            </Button>
          </div>
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Søk..."
          />
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {/* The detail pane, which also shows errors, is hidden behind the
              list on phones. */}
          {error && (
            <div className="mb-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive md:hidden">
              {error}
            </div>
          )}
          {filteredLicks.map((lick) => (
            <button
              key={lick.id}
              type="button"
              onClick={() => {
                setSelectedId(lick.id);
                setShowMobileDetail(true);
              }}
              className={`w-full rounded-md p-3 text-left transition-colors ${
                lick.id === selectedLick?.id
                  ? "bg-primary/15 text-foreground ring-1 ring-primary/30"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-medium">
                  {lick.title}
                </span>
                <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[10px]">
                  {lick.visibility}
                </span>
              </div>
              <div className="mt-1 text-xs">{lick.key ?? "Ukjent toneart"}</div>
              {lick.tags.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {lick.tags.slice(0, 3).map((tag) => (
                    <span
                      key={tag}
                      className="rounded border border-border px-1.5 py-0.5 text-[10px]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </button>
          ))}

          {filteredLicks.length === 0 && (
            <div className="p-6 text-center text-sm text-muted-foreground">
              <p>Ingen licks funnet.</p>
              {licks.length === 0 && (
                <Button
                  type="button"
                  variant="outline"
                  className="mt-3"
                  onClick={handleCreateExample}
                >
                  Lag eksempel
                </Button>
              )}
            </div>
          )}
        </div>
      </aside>

      <main
        className={`${showMobileDetail ? "block" : "hidden"} flex-1 overflow-y-auto p-3 md:block md:p-6`}
      >
        {error && (
          <div className="mb-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {!selectedLick ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            Legg til et lick for å bygge biblioteket ditt.
          </div>
        ) : (
          <div className="mx-auto max-w-5xl space-y-3 md:space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-2 md:gap-3">
              <div className="flex min-w-0 items-start gap-1">
                <button
                  type="button"
                  onClick={() => setShowMobileDetail(false)}
                  className="-ml-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground active:bg-muted md:hidden"
                  aria-label="Tilbake til listen"
                >
                  <ArrowLeft className="h-5 w-5" aria-hidden />
                </button>
                <div className="min-w-0">
                  <h2 className="text-xl font-semibold text-foreground md:text-2xl">
                    {selectedLick.title}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Original: {selectedLick.key ?? "ukjent"} · Viser:{" "}
                    {targetKey}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {canDelete && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleDelete(selectedLick)}
                  >
                    Slett
                  </Button>
                )}
                {canEdit && (
                  <Button asChild variant="outline">
                    <Link href={`/licks/${selectedLick.id}/edit`}>Rediger</Link>
                  </Button>
                )}
                <Button asChild className="hidden md:inline-flex">
                  <Link href="/licks/new">Legg til nytt</Link>
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-3 rounded-md border border-border bg-card/50 p-3 sm:grid-cols-[160px_220px_1fr] md:p-4">
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">Tonic</span>
                <select
                  value={targetTonic}
                  onChange={(event) => setTargetTonic(event.target.value)}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
                >
                  {TONIC_OPTIONS.map((tonic) => (
                    <option key={tonic} value={tonic}>
                      {tonic}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">Modus</span>
                <select
                  value={targetMode}
                  onChange={(event) =>
                    setTargetMode(event.target.value as ModeId)
                  }
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
                >
                  {HARMONY_SCALES.map((scale) => (
                    <option key={scale.id} value={scale.id}>
                      {scale.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="col-span-2 min-w-0 text-sm text-muted-foreground sm:col-span-1">
                <p className="mb-2 hidden text-xs text-muted-foreground/80 sm:block">
                  Transponering bruker samme tonesett: C ionisk og D dorisk
                  regnes som samme parent scale.
                </p>
                {selectedLick.description || "Ingen beskrivelse."}
              </div>
            </div>

            {[...validationWarnings, ...(transposed?.warnings ?? [])].length >
              0 && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
                {[...validationWarnings, ...(transposed?.warnings ?? [])].map(
                  (warning) => (
                    <div key={warning}>{warning}</div>
                  ),
                )}
              </div>
            )}

            <AlphaTabPreview alphaTex={alphaTex} />
          </div>
        )}
      </main>
    </div>
  );
}

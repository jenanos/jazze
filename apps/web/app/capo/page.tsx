"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import {
  chartChords,
  chartFromLegacyLines,
  parseChartText,
  type Chart,
} from "@repo/theory";
import {
  DEFAULT_MAX_CAPO,
  planCapo,
  songChords,
  type CapoShape,
} from "@repo/voicings";

import type { GroupInfo, Song } from "../charts/data";
import { useAuth } from "../lib/auth-context";
import { CapoPicker } from "./components/CapoPicker";
import {
  SectionCards,
  ShapeGallery,
  type Emphasis,
} from "./components/CapoChart";

const PASTE_ID = "__paste__";

/** Pasted text in bar notation, or the plain «Fm - B♭m» rows the page took before. */
function chartFromPaste(text: string): Chart {
  const parsed = parseChartText(text);
  if (parsed.ok) return parsed.chart;
  return chartFromLegacyLines(text.split("\n"));
}

const CAPO_INTRO =
  "Spill låter i vanskelige tonearter med åpne grep. Akkordene står som i noten; under hver ser du grepet du tar med capo. Be Claude eller ChatGPT om å lese en note med MCP-prompten «capo-fra-note», eller lim inn akkorder selv.";

export default function CapoPage() {
  return (
    <Suspense fallback={<Loading />}>
      <CapoView />
    </Suspense>
  );
}

function Loading() {
  return (
    <div className="flex h-64 items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary/30 border-t-primary" />
    </div>
  );
}

function CapoView() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedId = searchParams.get("song");

  const [songs, setSongs] = useState<Song[]>([]);
  const [groups, setGroups] = useState<GroupInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const [emphasis, setEmphasis] = useState<Emphasis>("shape");
  // Per song, the capo the user is looking at; unset means saved or best.
  const [chosen, setChosen] = useState<Record<string, number>>({});
  const [saveState, setSaveState] = useState<
    { status: "idle" } | { status: "saving" } | { status: "error"; message: string }
  >({ status: "idle" });

  useEffect(() => {
    async function load() {
      try {
        const [songsResponse, groupsResponse] = await Promise.all([
          fetch("/api/songs"),
          fetch("/api/groups"),
        ]);
        if (!songsResponse.ok) throw new Error("Kunne ikke hente låtene.");
        const data: Song[] = await songsResponse.json();
        data.sort((a, b) => a.title.localeCompare(b.title, "nb"));
        setSongs(data);
        if (groupsResponse.ok) setGroups(await groupsResponse.json());
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Ukjent feil.");
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, []);

  const selectedId =
    requestedId ?? (songs.length > 0 ? songs[0]!.id : PASTE_ID);
  const song = songs.find((entry) => entry.id === selectedId);
  const isPaste = selectedId === PASTE_ID;

  const sections = useMemo(() => {
    if (isPaste) {
      return [
        {
          id: "paste",
          label: "Akkorder",
          chart: chartFromPaste(pasted),
        },
      ];
    }
    return song?.sections ?? [];
  }, [isPaste, pasted, song]);

  const savedCapo = isPaste ? null : (song?.capo ?? null);

  const plan = useMemo(() => {
    // Score what is played (the arrangement); every shown chord gets a shape.
    const { played, shown } = songChords(
      sections.map((section) => ({
        id: section.id,
        chords: chartChords(section.chart),
      })),
      isPaste ? [] : song?.arrangement.map((entry) => entry.section),
    );
    return planCapo(played, {
      maxCapo: Math.max(DEFAULT_MAX_CAPO, savedCapo ?? 0),
      alsoShow: shown,
    });
  }, [sections, savedCapo, isPaste, song]);

  const capo = chosen[selectedId] ?? savedCapo ?? plan.recommendedCapo;
  const option = plan.options[capo] ?? plan.options[0]!;
  const shapesByChord = useMemo(
    () =>
      new Map<string, CapoShape>(
        option.shapes.map((shape) => [shape.original, shape]),
      ),
    [option],
  );

  const canEdit = useMemo(() => {
    if (!song || !user) return false;
    if (user.role === "admin" || song.userId === user.id) return true;
    return (
      song.visibility === "group" &&
      groups.some((group) => group.id === song.groupId)
    );
  }, [song, user, groups]);

  function selectSong(id: string) {
    setSaveState({ status: "idle" });
    router.replace(id === PASTE_ID ? "/capo?song=__paste__" : `/capo?song=${encodeURIComponent(id)}`);
  }

  async function saveCapo(value: number | null) {
    if (!song) return;
    setSaveState({ status: "saving" });
    try {
      const response = await fetch(`/api/songs/${encodeURIComponent(song.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ capo: value }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(data?.error ?? "Kunne ikke lagre capo.");
      }
      setSongs((list) =>
        list.map((entry) =>
          entry.id === song.id ? { ...entry, capo: value } : entry,
        ),
      );
      setChosen((map) => {
        const next = { ...map };
        delete next[song.id];
        return next;
      });
      setSaveState({ status: "idle" });
    } catch (cause) {
      setSaveState({
        status: "error",
        message: cause instanceof Error ? cause.message : "Kunne ikke lagre capo.",
      });
    }
  }

  if (isLoading) return <Loading />;
  if (error) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <p className="rounded-lg border border-destructive/40 bg-destructive/15 p-4 text-destructive">
          {error}
        </p>
      </div>
    );
  }

  const barreShapes = option.shapes.filter((shape) => shape.kind === "barre");
  const recommendedOption = plan.options[plan.recommendedCapo]!;
  const hasChords = option.shapes.length > 0;

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-4 p-3 md:p-6">
      <header className="space-y-1">
        <h1 className="sr-only text-2xl font-bold text-foreground md:not-sr-only">
          Capo
        </h1>
        <p className="hidden max-w-3xl text-sm text-muted-foreground md:block">
          {CAPO_INTRO}
        </p>
      </header>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="sr-only" htmlFor="capo-song">
          Låt
        </label>
        <select
          id="capo-song"
          value={selectedId}
          onChange={(event) => selectSong(event.target.value)}
          className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground sm:max-w-md"
        >
          {songs.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.title}
              {entry.artist ? ` – ${entry.artist}` : ""}
              {entry.capo ? ` (capo ${entry.capo})` : ""}
            </option>
          ))}
          <option value={PASTE_ID}>Lim inn akkorder …</option>
        </select>
        {song ? (
          <Link
            href="/charts"
            className="hidden text-sm text-muted-foreground hover:text-primary hover:underline sm:inline"
          >
            Rediger akkordene i Blekker
          </Link>
        ) : null}
      </div>

      {isPaste ? (
        <textarea
          value={pasted}
          onChange={(event) => setPasted(event.target.value)}
          rows={4}
          placeholder={"| Fm | B♭m | E♭ | A♭ |\n| D♭ | E♭ | Fm | % |"}
          className="w-full rounded-md border border-input bg-card p-3 font-mono text-sm text-foreground"
          aria-label="Akkorder"
        />
      ) : null}

      {!isPaste && !song ? (
        <p className="text-sm text-muted-foreground">Fant ikke låten.</p>
      ) : null}

      {hasChords ? (
        <>
          <div className="space-y-2 rounded-xl bg-card/70 p-3 ring-1 ring-border/60">
            <CapoPicker
              options={plan.options}
              selected={capo}
              recommended={plan.recommendedCapo}
              saved={savedCapo}
              onSelect={(value) => {
                setSaveState({ status: "idle" });
                setChosen((map) => ({ ...map, [selectedId]: value }));
              }}
            />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <p className="text-foreground">
                <strong>{capo === 0 ? "Uten capo" : `Capo på ${capo}. bånd`}</strong>
                {": "}
                {option.openCount} av {option.shapes.length} akkorder uten barré
                {barreShapes.length > 0 ? (
                  <span className="text-amber-500">
                    {" "}
                    (barré: {barreShapes.map((shape) => shape.original).join(", ")})
                  </span>
                ) : null}
                .
                {capo !== plan.recommendedCapo ? (
                  <span className="text-muted-foreground">
                    {" "}
                    Best er {plan.recommendedCapo === 0 ? "uten capo" : `capo ${plan.recommendedCapo}`} med{" "}
                    {recommendedOption.openCount} av {recommendedOption.shapes.length} åpne.
                  </span>
                ) : null}
              </p>
              {song && canEdit && capo !== savedCapo ? (
                <button
                  type="button"
                  disabled={saveState.status === "saving"}
                  onClick={() => saveCapo(capo)}
                  className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-60"
                >
                  {saveState.status === "saving"
                    ? "Lagrer …"
                    : `Lagre ${capo === 0 ? "uten capo" : `capo ${capo}`} på låten`}
                </button>
              ) : null}
              {saveState.status === "error" ? (
                <span className="text-sm text-destructive">{saveState.message}</span>
              ) : null}
            </div>
            {plan.unrecognized.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                Ikke lest som akkorder: {plan.unrecognized.join(", ")}
              </p>
            ) : null}
          </div>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Grep {capo > 0 ? `med capo ${capo}` : ""}
            </h2>
            <ShapeGallery shapes={option.shapes} capo={capo} />
          </section>

          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                {song ? song.title : "Akkorder"}
                {song?.key ? ` · ${song.key}` : ""}
              </h2>
              <div
                className="inline-flex rounded-md bg-muted p-0.5 text-xs"
                role="radiogroup"
                aria-label="Fremhev"
              >
                {(
                  [
                    ["shape", `Fremhev grep`],
                    ["original", "Fremhev original"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={emphasis === value}
                    onClick={() => setEmphasis(value)}
                    className={`rounded px-2 py-1 ${
                      emphasis === value
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <SectionCards
              sections={sections}
              timeSignature={isPaste ? null : (song?.timeSignature ?? null)}
              shapes={shapesByChord}
              emphasis={emphasis}
            />
            {song && song.arrangement.length > 1 ? (
              <p className="text-xs text-muted-foreground">
                Rekkefølge:{" "}
                {song.arrangement
                  .map(
                    ({ section: id }) =>
                      song.sections.find((section) => section.id === id)?.label ?? id,
                  )
                  .join(" → ")}
              </p>
            ) : null}
            <details className="rounded-lg bg-card/70 px-3 py-2 text-xs text-muted-foreground ring-1 ring-border/60 md:hidden">
              <summary className="cursor-pointer py-1 font-medium text-foreground">
                Om capo-siden
              </summary>
              <p className="pb-1 pt-1">{CAPO_INTRO}</p>
            </details>
            <p className="text-xs text-muted-foreground">
              <sup className="text-amber-500">*</sup> Grepet er forenklet, eller
              bassen i en skråstrekakkord er utelatt. Hold pekeren over en
              akkord for detaljer. Akkorder med oransje kant krever barré.
            </p>
          </section>
        </>
      ) : (
        <p className="rounded-xl bg-card/70 p-4 text-sm text-muted-foreground ring-1 ring-border/60">
          {isPaste
            ? "Lim inn akkordene, én rad per linje, f.eks. «| Fm | B♭m | E♭ | A♭ |» eller «Fm - B♭m - E♭ - A♭»."
            : "Låten har ingen akkorder ennå."}
        </p>
      )}
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { lickDataToAlphaTex, type LickData } from "@repo/theory";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { Textarea } from "@repo/ui/textarea";
import { AlphaTabPreview } from "./AlphaTabPreview";
import { TablatureEditor } from "./TablatureEditor";
import {
  formatApiError,
  type GroupOption,
  type LickCreateData,
  type LickResponse,
  type LickVisibility,
} from "./types";

interface LickEditorPageProps {
  lickId?: string;
}

type EditorMode = "create" | "edit";

const BLANK_LICK_DATA: LickData = {
  version: 1,
  meter: "4/4",
  feel: "straight",
  events: [
    { bar: 1, beat: 1, duration: "8", string: 1, fret: 5 },
    { bar: 1, beat: 1.5, duration: "8", string: 1, fret: 8 },
    { bar: 1, beat: 2, duration: "8", string: 2, fret: 8 },
    { bar: 1, beat: 2.5, duration: "8", string: 2, fret: 5 },
  ],
};

function createInitialDraft(): LickCreateData {
  return {
    title: "Nytt lick",
    key: "A aeolian",
    description: "",
    tags: [],
    tuning: "EADGBE",
    visibility: "private",
    groupId: null,
    data: BLANK_LICK_DATA,
  };
}

function normalizeLickFeel(feel: unknown): LickData["feel"] {
  if (feel === "triplet") return "triplets";
  if (feel === "straight" || feel === "swing" || feel === "triplets") {
    return feel;
  }
  return "straight";
}

function normalizeLoadedLick(lick: LickResponse): LickCreateData {
  return {
    title: lick.title,
    key: lick.key ?? "",
    description: lick.description ?? "",
    tags: lick.tags ?? [],
    tuning: lick.tuning ?? "EADGBE",
    visibility: lick.visibility,
    groupId: lick.groupId,
    data: {
      version: 1,
      meter: lick.data.meter || "4/4",
      feel: normalizeLickFeel(lick.data.feel),
      events: lick.data.events ?? [],
    },
  };
}

function parseTags(value: string): string[] {
  return value
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

export function LickEditorPage({ lickId }: LickEditorPageProps) {
  const router = useRouter();
  const mode: EditorMode = lickId ? "edit" : "create";
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [draft, setDraft] = useState<LickCreateData>(() =>
    createInitialDraft(),
  );
  const [visibility, setVisibility] = useState<LickVisibility>("private");
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [isLoading, setIsLoading] = useState(Boolean(lickId));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchEditorData() {
      setIsLoading(Boolean(lickId));
      setError(null);
      try {
        const [groupsRes, lickRes] = await Promise.all([
          fetch("/api/groups"),
          lickId ? fetch(`/api/licks/${lickId}`) : Promise.resolve(null),
        ]);

        if (groupsRes.ok) {
          const groupData = (await groupsRes.json()) as GroupOption[];
          setGroups(
            groupData.map((group) => ({ id: group.id, name: group.name })),
          );
        }

        if (lickRes) {
          if (!lickRes.ok) {
            throw new Error("Kunne ikke hente lick.");
          }
          const loaded = (await lickRes.json()) as LickResponse;
          const nextDraft = normalizeLoadedLick(loaded);
          setDraft(nextDraft);
          setVisibility(nextDraft.visibility ?? "private");
          setSelectedGroupId(nextDraft.groupId ?? "");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Ukjent feil.");
      } finally {
        setIsLoading(false);
      }
    }

    fetchEditorData();
  }, [lickId]);

  const previewAlphaTex = useMemo(
    () =>
      lickDataToAlphaTex(draft.data, {
        title: draft.title || "Lick",
        subtitle: draft.key || undefined,
      }),
    [draft],
  );

  const updateData = (data: LickData) => {
    setDraft((current) => ({ ...current, data }));
  };

  const save = async () => {
    if (!draft.title.trim()) {
      setError("Gi licket en tittel før du lagrer.");
      return;
    }
    if (visibility === "group" && !selectedGroupId) {
      setError("Velg en gruppe for gruppesynlighet.");
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const payload: LickCreateData = {
        ...draft,
        title: draft.title.trim(),
        key: draft.key?.trim() || null,
        description: draft.description?.trim() || null,
        tags: draft.tags ?? [],
        tuning: draft.tuning?.trim() || null,
        visibility,
        groupId: visibility === "group" ? selectedGroupId : null,
        data: draft.data,
      };

      const response = await fetch(
        lickId ? `/api/licks/${lickId}` : "/api/licks",
        {
          method: lickId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(formatApiError(body, "Kunne ikke lagre lick."));
      }

      const saved = (await response.json()) as LickResponse;
      router.push(`/licks?selected=${saved.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kunne ikke lagre lick.");
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary/30 border-t-primary" />
      </div>
    );
  }

  return (
    <main className="h-full overflow-y-auto bg-background p-3 md:p-6">
      <div className="mx-auto max-w-7xl space-y-4 md:space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 md:items-start">
          <div>
            <h1 className="text-xl font-semibold text-foreground md:text-2xl">
              {mode === "edit" ? "Rediger lick" : "Legg til lick"}
            </h1>
            <p className="hidden text-sm text-muted-foreground md:block">
              WYSIWYG tab-editor med live preview.
            </p>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="outline">
              <Link href="/licks">Tilbake</Link>
            </Button>
            <Button type="button" onClick={save} disabled={isSaving}>
              {isSaving ? "Lagrer..." : "Lagre"}
            </Button>
          </div>
        </div>

        {error && (
          <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(320px,0.8fr)_minmax(420px,1.2fr)]">
          <section className="min-w-0 space-y-4 rounded-md border border-border bg-card/50 p-3 md:p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">Tittel</span>
                <Input
                  value={draft.title}
                  onChange={(event) =>
                    setDraft({ ...draft, title: event.target.value })
                  }
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">Toneart</span>
                <Input
                  value={draft.key ?? ""}
                  onChange={(event) =>
                    setDraft({ ...draft, key: event.target.value })
                  }
                  placeholder="A aeolian"
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">Tags</span>
                <Input
                  value={(draft.tags ?? []).join(", ")}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      tags: parseTags(event.target.value),
                    })
                  }
                  placeholder="blues, pentatonic"
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">Tuning</span>
                <Input
                  value={draft.tuning ?? ""}
                  onChange={(event) =>
                    setDraft({ ...draft, tuning: event.target.value })
                  }
                  placeholder="EADGBE"
                />
              </label>
            </div>

            <label className="block space-y-1 text-sm">
              <span className="text-muted-foreground">Beskrivelse</span>
              <Textarea
                value={draft.description ?? ""}
                onChange={(event) =>
                  setDraft({ ...draft, description: event.target.value })
                }
                className="min-h-24"
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="text-muted-foreground">Synlighet</span>
                <select
                  value={visibility}
                  onChange={(event) =>
                    setVisibility(event.target.value as LickVisibility)
                  }
                  className="h-9 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
                >
                  <option value="private">Privat</option>
                  <option value="group">Gruppe</option>
                  <option value="shared">Delt</option>
                </select>
              </label>
              {visibility === "group" && (
                <label className="space-y-1 text-sm">
                  <span className="text-muted-foreground">Gruppe</span>
                  <select
                    value={selectedGroupId}
                    onChange={(event) => setSelectedGroupId(event.target.value)}
                    className="h-9 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
                  >
                    <option value="">Velg gruppe</option>
                    {groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <p className="border-t border-border pt-4 text-xs text-muted-foreground">
              Vil du transkribere en lick fra tab, noter eller bilde? Koble en
              AI-assistent til Jazze under Innstillinger → Tilkoblede apper, og
              be den legge inn licken.
            </p>
          </section>

          <section className="min-w-0 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Tabulatur
              </h2>
              <p className="text-xs text-muted-foreground">
                Klikk en celle for å redigere. Bruk verktøylinjen for varighet
                og teknikker.
              </p>
            </div>
            <TablatureEditor data={draft.data} onChange={updateData} />

            <div className="space-y-2">
              <h2 className="text-sm font-semibold text-foreground">Preview</h2>
              <AlphaTabPreview alphaTex={previewAlphaTex} />
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

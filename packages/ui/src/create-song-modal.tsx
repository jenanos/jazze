"use client";

import React, { useState } from "react";
import { TONIC_OPTIONS, SCALES, type ModeId } from "@repo/theory";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { cn } from "./utils";

const HARMONY_SCALES = SCALES.filter((s) => s.isHarmony);

interface CreateSongData {
    id?: string;
    title: string;
    artist?: string;
    key?: string;
    notes?: string;
    arrangement?: string[];
    sections?: {
        id: string;
        label: string;
        description?: string;
        chordLines: string[];
        degreeLines: string[];
        notes?: string;
    }[];
    visibility?: "private" | "group" | "shared";
    groupId?: string | null;
}

type SongVisibility = "private" | "group" | "shared";

interface GroupOption {
    id: string;
    name: string;
}

const VISIBILITY_OPTIONS = [
    { value: "private" as const, label: "Privat", desc: "Kun for deg" },
    { value: "group" as const, label: "Gruppe", desc: "Delt med en gruppe" },
    { value: "shared" as const, label: "Felles", desc: "Synlig for alle" },
] as const;

function VisibilitySelector({
    visibility,
    onVisibilityChange,
    selectedGroupId,
    onGroupIdChange,
    groups,
    idSuffix = "",
}: {
    visibility: SongVisibility;
    onVisibilityChange: (v: SongVisibility) => void;
    selectedGroupId: string;
    onGroupIdChange: (id: string) => void;
    groups: GroupOption[];
    idSuffix?: string;
}) {
    return (
        <div className="space-y-2">
            <Label>Synlighet</Label>
            <div className="flex gap-2">
                {VISIBILITY_OPTIONS.map((opt) => (
                    <button
                        key={opt.value}
                        type="button"
                        onClick={() => onVisibilityChange(opt.value)}
                        className={cn(
                            "flex-1 rounded-md border p-2 text-left transition-colors",
                            visibility === opt.value
                                ? "border-primary bg-primary/10 text-foreground"
                                : "border-border bg-muted text-muted-foreground hover:border-foreground/30",
                        )}
                    >
                        <div className="text-sm font-medium">{opt.label}</div>
                        <div className="text-[10px]">{opt.desc}</div>
                    </button>
                ))}
            </div>
            {visibility === "group" && groups.length > 0 && (
                <div className="mt-2">
                    <Label htmlFor={`song-group${idSuffix}`}>Gruppe</Label>
                    <select
                        id={`song-group${idSuffix}`}
                        className="w-full rounded-md border border-border bg-muted px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-primary mt-1"
                        value={selectedGroupId}
                        onChange={(e) => onGroupIdChange(e.target.value)}
                    >
                        <option value="">Velg gruppe...</option>
                        {groups.map((g) => (
                            <option key={g.id} value={g.id}>
                                {g.name}
                            </option>
                        ))}
                    </select>
                </div>
            )}
            {visibility === "group" && groups.length === 0 && (
                <p className="text-xs text-muted-foreground mt-1">
                    Du har ingen grupper ennå. Be admin om å opprette en.
                </p>
            )}
        </div>
    );
}

interface CreateSongModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (data: CreateSongData) => Promise<void>;
    groups?: GroupOption[];
}

export function CreateSongModal({
    isOpen,
    onClose,
    onSave,
    groups = [],
}: CreateSongModalProps) {
    const [title, setTitle] = useState("");
    const [artist, setArtist] = useState("");
    const [tonic, setTonic] = useState("C");
    const [modeId, setModeId] = useState<ModeId>("ionian");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [visibility, setVisibility] = useState<SongVisibility>("private");
    const [selectedGroupId, setSelectedGroupId] = useState<string>("");

    if (!isOpen) return null;

    const resetAndClose = () => {
        onClose();
        setError("");
        setVisibility("private");
        setSelectedGroupId("");
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim()) {
            setError("Tittel er påkrevd");
            return;
        }

        if (visibility === "group" && !selectedGroupId) {
            setError("Velg en gruppe for gruppesynlighet");
            return;
        }

        setIsSubmitting(true);
        setError("");

        try {
            await onSave({
                title,
                artist,
                key: `${tonic} ${modeId}`,
                visibility,
                groupId: visibility === "group" ? selectedGroupId : null,
            });
            resetAndClose();
            // Reset form
            setTitle("");
            setArtist("");
            setTonic("C");
            setModeId("ionian");
        } catch (err) {
            setError("Kunne ikke lagre låt. Prøv igjen.");
            console.error(err);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <div
                className="absolute inset-0 bg-background/80 backdrop-blur-sm"
                onClick={onClose}
            />

            <div
                className={cn(
                    "bg-card rounded-xl shadow-lg border border-border w-full max-w-lg overflow-hidden relative z-10 max-h-[90vh] flex flex-col",
                    "animate-in fade-in zoom-in-95 duration-200",
                )}
            >
                <form
                    onSubmit={handleSubmit}
                    className="flex flex-col overflow-hidden"
                >
                    {/* Header */}
                    <div className="flex-none p-4 border-b border-border bg-muted/50 flex items-center justify-between">
                        <h3 className="font-bold text-lg text-card-foreground">
                            Ny låt
                        </h3>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={resetAndClose}
                            className="size-8"
                        >
                            <svg
                                xmlns="http://www.w3.org/2000/svg"
                                className="size-4"
                                viewBox="0 0 20 20"
                                fill="currentColor"
                            >
                                <path
                                    fillRule="evenodd"
                                    d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                                    clipRule="evenodd"
                                />
                            </svg>
                            <span className="sr-only">Lukk</span>
                        </Button>
                    </div>

                    {/* Content - scrollable */}
                    <div className="flex-1 overflow-y-auto p-4 space-y-4">
                        {error && (
                            <div className="bg-destructive/10 text-destructive text-sm p-3 rounded-md border border-destructive/20">
                                {error}
                            </div>
                        )}

                        <div className="space-y-2">
                            <Label htmlFor="song-title">
                                Tittel{" "}
                                <span className="text-destructive">*</span>
                            </Label>
                            <Input
                                id="song-title"
                                type="text"
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="f.eks. Kjærlighed"
                                autoFocus
                            />
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="song-artist">Artist</Label>
                            <Input
                                id="song-artist"
                                type="text"
                                value={artist}
                                onChange={(e) => setArtist(e.target.value)}
                                placeholder="f.eks. Gete"
                            />
                        </div>

                        <div className="space-y-2">
                            <Label>Toneart (Key)</Label>
                            <div className="flex gap-2">
                                <div className="flex flex-col flex-1">
                                    <label className="text-[10px] uppercase font-bold text-muted-foreground mb-0.5">
                                        Grunntone
                                    </label>
                                    <select
                                        id="song-key-tonic"
                                        className="rounded-md border border-border bg-muted px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-primary"
                                        value={tonic}
                                        onChange={(e) =>
                                            setTonic(e.target.value)
                                        }
                                    >
                                        {TONIC_OPTIONS.map((opt) => (
                                            <option key={opt} value={opt}>
                                                {opt}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="flex flex-col flex-1">
                                    <label className="text-[10px] uppercase font-bold text-muted-foreground mb-0.5">
                                        Modalitet
                                    </label>
                                    <select
                                        id="song-key-mode"
                                        className="rounded-md border border-border bg-muted px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-primary"
                                        value={modeId}
                                        onChange={(e) =>
                                            setModeId(e.target.value as ModeId)
                                        }
                                    >
                                        {HARMONY_SCALES.map((scale) => (
                                            <option
                                                key={scale.id}
                                                value={scale.id}
                                            >
                                                {scale.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>

                        {/* Visibility selector */}
                        <VisibilitySelector
                            visibility={visibility}
                            onVisibilityChange={setVisibility}
                            selectedGroupId={selectedGroupId}
                            onGroupIdChange={setSelectedGroupId}
                            groups={groups}
                        />

                        <div className="rounded-md border border-border bg-muted/30 p-3">
                            <p className="text-sm text-muted-foreground">
                                Vil du legge inn en hel låt fra noter, PDF eller
                                bilde? Koble en AI-assistent som Claude eller
                                ChatGPT til Jazze under Innstillinger →
                                Tilkoblede apper, og be den importere låten.
                            </p>
                        </div>
                    </div>

                    {/* Footer */}
                    <div className="flex-none p-4 border-t border-border bg-muted/50 flex justify-end gap-2">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={resetAndClose}
                            disabled={isSubmitting}
                        >
                            Avbryt
                        </Button>
                        <Button type="submit" disabled={isSubmitting}>
                            {isSubmitting ? (
                                <>
                                    <span className="size-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                                    Lagrer...
                                </>
                            ) : (
                                "Opprett låt"
                            )}
                        </Button>
                    </div>
                </form>
            </div>
        </div>
    );
}


import type { Chart } from "@repo/theory";

export type SongVisibility = "private" | "group" | "shared";

export interface Section {
    id: string;
    label: string;
    description?: string; // Tilleggsbeskrivelse ved siden av label-dropdown
    /** Taktene i seksjonen (ADR 0003). */
    chart: Chart;
    notes?: string; // NY: seksjonsnotater
}

/** One play of a section; the note applies to this play only. */
export interface ArrangementEntry {
    section: string;
    note?: string;
}

export interface Song {
    id: string;
    title: string;
    artist?: string;
    key?: string;
    /** Capo fret for the capo page; chords stay as written. */
    capo?: number | null;
    /** Beats per minute, or null. */
    tempo?: number | null;
    /** e.g. "3/4"; null means 4/4. */
    timeSignature?: string | null;
    sections: Section[];
    arrangement: ArrangementEntry[];
    notes?: string; // sang-notater (som før)
    visibility: SongVisibility;
    userId?: string | null;
    groupId?: string | null;
}

export interface GroupInfo {
    id: string;
    name: string;
    members: {
        id: string;
        userId: string;
        role: string;
        name: string | null;
        email: string;
    }[];
    songCount: number;
}

export const initialSongs: Song[] = []; // Empty, as we fetch from API/DB

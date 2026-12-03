import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import type { McpSession } from "./auth/session";
import { MCP_SERVER_NAME, MCP_SERVER_VERSION } from "./constants";
import { registerPrompts } from "./prompts";
import { createToolRegistry, type McpToolDefinition } from "./tools";
import { sessionHasToolScope } from "./tools/define";

/**
 * Sent once at initialization. Most clients put it in the model's context, so
 * it carries the conventions the old copy-paste LLM import prompt used to
 * explain. Keep it short: it is paid for on every conversation.
 */
export const MCP_SERVER_INSTRUCTIONS = `Jazze is a music theory app for guitarists. It stores the user's songs (chord charts), licks (short phrases in tab) and a shared library of saved chord progressions, and has a theory engine for keys, scales, substitutions and progressions. Text in the app is Norwegian; write titles, labels and notes in Norwegian unless the user asks otherwise.

Songs (chord charts):
- A song has a key, sections and an arrangement. Check list-songs before creating one so it is not added twice.
- To import a song from sheet music, a chord sheet, a PDF or a photo, read it carefully and create it in one call with create-song and all its sections. The importer-lat prompt describes the whole job.
- key is «<tonic> <mode>», e.g. «F aeolian», «C ionian». Modes: ionian (major), dorian, phrygian, lydian, mixolydian, aeolian (minor), locrian, harmonic_minor.
- Section label is one of Intro, Vers, Pre-chorus, Refreng, Bridge, Mellomspill, Outro. Put anything more in description («del 1 (atmos)», «2»), never in the label.
- chordLines: one string per row of the chart, chords separated by « - ». A time signature change is an inline token before the chords it applies to: «5/4 Cmaj7 - G/B - 6/4 B/D# - Em». Write a time signature only where it changes; leave it out for a section in 4/4. Never write repeat marks (x2) or bar counts as chords; write repeated rows out or mention them in notes.
- degreeLines: roman numerals for the same rows and chords (i, ii, III, IV, V7, bVII …), separated by « - », without time signatures. analyze-chords computes them from the key; check its «?» results yourself.
- The arrangement is the play order as section ids, and a section can occur several times (verse, chorus, verse, chorus). Define each distinct section once and repeat it in the arrangement instead of copying it.
- Change one section with update-song-section, add with add-song-sections, and change order or metadata with update-song. Changing the key does not move the chords; use transpose-chords if the user wants the song in another key.

Capo (open shapes):
- The user prefers open chords and uses a capo for keys with flats and sharps. A song's capo is the fret they play it with; chords stay as written in the sheet music (sounding pitch), and the app's capo page shows each chord next to the shape to play (Fm with capo 1 is an Em shape).
- When the user shares sheet music to play with a capo, store the chords as written, run suggest-capo on the chord lines, and save the recommended fret (or the one the user chooses) as capo with create-song or update-song. Never write the shapes into chordLines. The capo-fra-note prompt describes the whole job.
- Tell the user the capo fret and the shapes, and mention chords that still need a barre or were simplified.

Licks:
- A lick's tablature is data: { version: 1, meter, feel, events }. Each event has bar and beat (1-based; 1.5 is the offbeat of beat 1), duration (1, 2, 4, 8, 16 …; 8t for an eighth-note triplet) and either string (1 = high E, 6 = low E) and fret, or rest: true. Techniques: slide, hammer, pull, bend, vibrato, tie, ghost; slide and bend take toFret.
- feel is straight, swing or triplets. The importer-lick prompt describes transcribing a lick.

Sharing:
- New songs and licks are private. visibility group shares with a group from list-groups (e.g. the band); shared makes it visible to everyone who uses Jazze. Ask the user before sharing anything.
- Group members can change a group's songs and licks, but only the owner can delete them or change who sees them. canEdit and canDelete tell you what this user may do.

Saved progressions are one library shared by everyone who uses the progressions page; save there only when the user asks. find-progressions searches the built-in curated progressions.

Theory tools (get-diatonic-chords, get-scale, analyze-chords, transpose-chords, find-progressions, suggest-substitutions, get-chord-voicings, suggest-capo) use the same engine as the app; prefer them over your own reasoning when you show the user results that should match the app.

Every update tool accepts expectedUpdatedAt from your last read; a CONFLICT error means someone changed the data, so read again before retrying. Delete only mistakes and duplicates, and confirm with the user first. get-server-info shows which domains this token may read and change.`;

type McpServerDependencies = {
  session: McpSession;
  now?: () => Date;
  tools?: McpToolDefinition[];
};

/**
 * Builds a server for exactly one request. The transport is stateless, so a
 * fresh instance per request is not overhead we are avoiding — it is what lets
 * the tool list be shaped by this token's scopes.
 *
 * Out-of-scope tools are registered and then disabled rather than skipped: the
 * scope guard inside each tool still runs on `tools/call`, so filtering the
 * list is presentation, not the security boundary.
 */
export function createMcpServer({
  session,
  now = () => new Date(),
  tools = createToolRegistry(now),
}: McpServerDependencies) {
  const server = new McpServer(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    { instructions: MCP_SERVER_INSTRUCTIONS },
  );

  for (const tool of tools) {
    const registered = tool.register(server, session);

    if (!sessionHasToolScope(session, tool.scope)) {
      registered.disable();
    }
  }

  registerPrompts(server, session);

  return server;
}

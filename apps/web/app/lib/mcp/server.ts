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
- A song has a key, a tempo, a time signature, sections with bars, and an arrangement. Check list-songs before creating one so it is not added twice.
- To import a song from sheet music, a chord sheet, a PDF or a photo, read it carefully and create it in one call with create-song and all its sections. The importer-lat prompt describes the whole job.
- key is «<tonic> <mode>», e.g. «F aeolian», «C ionian» («F dur» is F ionian). Modes: ionian (major), dorian, phrygian, lydian, mixolydian, aeolian (minor), locrian, harmonic_minor. tempo is the ♩= number; timeSignature the one the song starts in (omit for 4/4).
- Section label is one of Intro, Vers, Pre-chorus, Refreng, Bridge, Mellomspill, Outro. Put anything more in description («del 1 (atmos)», «breakdown»), never in the label.
- bars is the section in bar notation, one string per row as on the sheet:
  «|» separates bars: «| F | C | Gm | B♭maj7 |».
  Chords in one bar share it evenly: «| C G |» is two beats each in 4/4, «| B♭ C D C/E |» one beat each. With «.» every token is one beat: «| C . . G |» is C for three beats, G on beat 4.
  «|:» and «:|» are repeat signs, « :| x3» means three times in all. «1.» and «2.» start a volta: «|: F | 1. C :| 2. G |».
  «3/4» changes the time signature from that bar on: «| 3/4 F C F | 4/4 F |».
  «%» repeats the bar before, «N.C.» is no chord, «"…"» is text over the bar: «| "breakdown riff" F | "hits på 1& 2& 3&" Gm |».
  Write chords exactly as on the sheet (B♭maj7, C/E, F♯m7♭5). Bars without a chord symbol over them continue the chord before: write «%».
- Define each distinct section once and give the play order in arrangement, repeating a section id where it is played again. A section that is played with different bars (e.g. a breakdown verse) is its own section. Unroll D.S., D.C. and coda jumps into the arrangement. An arrangement entry can be { section, note } for a note that applies to that play only («2. runde kick og gitar»).
- A sheet written out from start to end (every verse and chorus in full) is still stored as distinct sections plus an arrangement.
- Degrees are computed by the app, not stored; analyze-chords shows them.
- Change one section with update-song-section, add with add-song-sections, and change order or metadata with update-song. Changing the key does not move the chords; use transpose-chords if the user wants the song in another key.

Original files:
- The sheet music a song was transcribed from (PDF or image) is kept with the song, unchanged, and listed in get-song's files. When you transcribe a file you can read locally (Claude Code), upload it after create-song: create-song-file-upload-link gives a URL, then «curl -sS -F file=@"<path>" <uploadUrl>». In a chat without file access, tell the user to upload it on the song in Jazze.
- One file per song is normal. A PDF with two songs should be split first.

Capo (open shapes):
- The user prefers open chords and uses a capo for keys with flats and sharps. A song's capo is the fret they play it with; chords stay as written in the sheet music (sounding pitch), and the app's capo page shows each chord next to the shape to play (Fm with capo 1 is an Em shape).
- When the user shares sheet music to play with a capo, store the chords as written, run suggest-capo on the bars in play order, and save the recommended fret (or the one the user chooses) as capo with create-song or update-song. Never write the shapes into bars. The capo-fra-note prompt describes the whole job.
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

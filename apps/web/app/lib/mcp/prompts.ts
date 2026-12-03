import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { sessionHasScope, type McpSession } from "./auth/session";

/**
 * Ready-made workflows a client can offer the user. They replace the
 * copy-paste prompts of the old LLM import: the conventions are the same, but
 * the assistant saves the result itself through the tools instead of handing
 * JSON back to be pasted in. A prompt is only text; the tools it names still
 * check their scopes, and prompts whose tools this token cannot call are not
 * registered.
 */
export function registerPrompts(server: McpServer, session: McpSession) {
  if (sessionHasScope(session, "songs:write")) {
    registerSongImportPrompt(server);
  }
  if (sessionHasScope(session, "licks:write")) {
    registerLickImportPrompt(server);
  }
}

export function songImportPromptText(hint?: string) {
  return [
    "Legg inn låten fra noten, akkordarket, PDF-en eller bildet jeg har delt, som en ny låt i Jazze.",
    hint?.trim() ? `Om låten: ${hint.trim()}` : null,
    "1. Sjekk med list-songs at låten ikke finnes fra før. Finnes den, spør om jeg vil oppdatere den i stedet.",
    "2. Les av tittel, artist og toneart. Toneart skrives som «<grunntone> <modus>», f.eks. «F aeolian» eller «C ionian».",
    "3. Del låten i seksjoner. label er en av Intro, Vers, Pre-chorus, Refreng, Bridge, Mellomspill eller Outro; resten («del 1 (atmos)», «2», «(groove)») skal i description, aldri i label.",
    "4. chordLines: én streng per rad, akkorder skilt med « - ». Taktartskifter skrives inline foran akkordene de gjelder, f.eks. «5/4 Cmaj7 - G/B - 6/4 B/D# - Em», og bare der taktarten endres. Ikke skriv repetisjoner (x2) eller antall takter som akkorder; skriv radene ut, eller nevn det i notes.",
    "5. degreeLines: romertall for de samme radene og akkordene, uten taktarter. Bruk analyze-chords med tonearten og rett opp «?» selv.",
    "6. Definer hver ulike seksjon én gang og bygg arrangement som rekkefølgen de spilles i, med samme seksjons-id flere ganger der en seksjon gjentas.",
    "7. Opprett alt i ett kall med create-song. Den blir privat; spør meg før du deler den med en gruppe (list-groups) eller alle.",
    "8. Avslutt med en kort oppsummering: seksjonene, arrangementet og det du var usikker på.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function lickImportPromptText(hint?: string) {
  return [
    "Transkriber licken fra taben, noten, bildet eller beskrivelsen jeg har delt, og lagre den i Jazze.",
    hint?.trim() ? `Om licken: ${hint.trim()}` : null,
    "1. Gi den en kort tittel, toneart («A aeolian»), stemming (standard EADGBE) og noen tags (blues, pentatonic …).",
    "2. data har version 1, meter (f.eks. 4/4) og feel: straight, swing eller triplets.",
    "3. Hver note er en event med bar og beat (fra 1; 1.5 er offbeat på slag 1), duration (1, 2, 4, 8, 16 …; 8t for åttedelstriol), string (1 er lys E, 6 er mørk E) og fret. Pauser har rest: true og ingen string eller fret.",
    "4. Teknikker: slide, hammer, pull, bend, vibrato, tie og ghost. slide og bend tar toFret.",
    "5. Lagre med create-lick. Den blir privat; spør meg før du deler den. Vis merknadene i warnings hvis det kommer noen.",
  ]
    .filter(Boolean)
    .join("\n");
}

const hintSchema = z
  .string()
  .max(500)
  .optional()
  .describe("Valgfritt: tittel, artist eller annet som hjelper.");

function registerSongImportPrompt(server: McpServer) {
  server.registerPrompt(
    "importer-lat",
    {
      title: "Importer låt fra note eller bilde",
      description:
        "Leser en note, et akkordark, en PDF eller et bilde og legger det inn som en låt med seksjoner, trinn og arrangement.",
      argsSchema: { om: hintSchema },
    },
    ({ om }) => ({
      messages: [
        {
          role: "user",
          content: { type: "text", text: songImportPromptText(om) },
        },
      ],
    }),
  );
}

function registerLickImportPrompt(server: McpServer) {
  server.registerPrompt(
    "importer-lick",
    {
      title: "Transkriber lick",
      description:
        "Transkriberer en lick fra tab, note, bilde eller beskrivelse og lagrer den med tabulatur.",
      argsSchema: { om: hintSchema },
    },
    ({ om }) => ({
      messages: [
        {
          role: "user",
          content: { type: "text", text: lickImportPromptText(om) },
        },
      ],
    }),
  );
}

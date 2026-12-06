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
    registerFolderImportPrompt(server);
    registerCapoPrompt(server);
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
    "2. Les av tittel, artist, toneart, tempo (♩=) og taktart. Toneart skrives som «<grunntone> <modus>», f.eks. «F aeolian» eller «C ionian» (F dur er F ionian).",
    "3. Del låten i seksjoner. label er en av Intro, Vers, Pre-chorus, Refreng, Bridge, Mellomspill eller Outro; resten («del 1 (atmos)», «breakdown», «(groove)») skal i description, aldri i label. En seksjon som spilles med andre takter enn de andre (f.eks. et breakdown-vers) blir en egen seksjon.",
    "4. bars: taktene i seksjonen i taktnotasjonen fra serverinstruksjonene, én streng per rad som på arket, f.eks. «|: F | C | Gm | B♭maj7 :|». Få med alle takter, flere akkorder i samme takt (bruk . når de ikke deler takten likt), repriser, volter, taktartskifter og tekst over taktene («belgspel-melodi», «hits», «rit.»). Takter uten ny akkord skrives %.",
    "5. Definer hver ulike seksjon én gang og bygg arrangement som rekkefølgen de spilles i, med samme seksjons-id flere ganger der en seksjon gjentas. Løs opp D.S., D.C. og coda i rekkefølgen. Merknader som bare gjelder én gjennomspilling («2. runde kick og gitar») blir { section, note }. Er arket skrevet ut fra start til slutt, gjør det om til seksjoner og arrangement på samme måte.",
    "6. Tell taktene i hver seksjon og sammenlign med arket før du lagrer.",
    "7. Opprett alt i ett kall med create-song. Den blir privat; spør meg før du deler den med en gruppe (list-groups) eller alle.",
    "Har du fila lokalt (f.eks. i Claude Code), last opp originalen til låten etterpå: create-song-file-upload-link og «curl -sS -F file=@\"<sti>\" <uploadUrl>».",
    "8. Avslutt med en kort oppsummering: seksjonene med antall takter, arrangementet og det du var usikker på. Nevner svaret akkorder Jazze ikke kan lese, rett dem opp.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function folderImportPromptText(folder?: string) {
  return [
    `Gå gjennom notene i mappa ${folder?.trim() ? `«${folder.trim()}»` : "jeg peker på"} (PDF og bilder) og legg dem inn i Jazze, én låt per fil, med originalfila lagret på låten.`,
    "1. List filene først og vis meg hvor mange det er. Hent list-songs (alle sider) én gang, så du ser hva som finnes.",
    "2. Ta én fil om gangen. Les den nøye og legg den inn slik importer-lat beskriver: tittel, artist, toneart, tempo, seksjoner med bars, og arrangement med merknader.",
    "3. Finnes låten fra før uten originalfil, ikke lag den på nytt: last bare opp fila til den. Har den allerede fila (samme navn i files), hopp over.",
    "4. Last opp originalen: create-song-file-upload-link for låten, så «curl -sS -F file=@\"<sti>\" <uploadUrl>». Sjekk at svaret har status 201.",
    "5. Er en fil uleselig, har flere låter, eller er du usikker på mye, hopp over den og noter hvorfor.",
    "6. Før en logg underveis, og avslutt med en tabell: fil, låt, antall seksjoner og takter, og om noe må sjekkes. Låtene blir private.",
  ].join("\n");
}

export function capoPromptText(hint?: string) {
  return [
    "Jeg vil spille låten fra noten, akkordarket eller bildet jeg har delt med capo og flest mulig åpne grep. Legg den inn i Jazze med riktig capo.",
    hint?.trim() ? `Om låten: ${hint.trim()}` : null,
    "1. Sjekk med list-songs om låten finnes fra før. Finnes den, bruk den og oppdater capo i stedet for å lage en ny.",
    "2. Les av akkordene nøyaktig slik de står i noten (klingende toner, f.eks. Fm, B♭m7, E♭/G). Ikke transponer dem og ikke skriv grepene inn i bars.",
    "3. Kjør suggest-capo med taktene (bars) i den rekkefølgen låten spilles, med gjentatte seksjoner gjentatt. Den gir anbefalt capo, grepet for hver akkord og hvilke capo-plasseringer som ellers fungerer.",
    "4. Opprett låten med create-song som i importer-lat (tittel, toneart, tempo, seksjoner med bars, arrangement), og sett capo til anbefalt bånd. Har jeg sagt hvilken capo jeg vil bruke, bruk den.",
    "5. Oppsummer: capo-båndet, hver originalakkord → grep (f.eks. Fm → Em), og akkorder som fortsatt krever barré eller er forenklet. Nevn et alternativt capo-bånd hvis det er nesten like godt.",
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
        "Leser en note, et akkordark, en PDF eller et bilde og legger det inn som en låt med seksjoner, takter og arrangement.",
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

function registerFolderImportPrompt(server: McpServer) {
  server.registerPrompt(
    "importer-mappe",
    {
      title: "Importer en mappe med noter",
      description:
        "For Claude Code og andre med filtilgang: legger inn hver PDF og hvert bilde i en mappe som en låt, og laster opp originalfila til låten.",
      argsSchema: {
        mappe: z
          .string()
          .max(500)
          .optional()
          .describe("Stien til mappa med noter."),
      },
    },
    ({ mappe }) => ({
      messages: [
        {
          role: "user",
          content: { type: "text", text: folderImportPromptText(mappe) },
        },
      ],
    }),
  );
}

function registerCapoPrompt(server: McpServer) {
  server.registerPrompt(
    "capo-fra-note",
    {
      title: "Capo-ark fra note eller bilde",
      description:
        "Leser akkordene fra en note eller et bilde, finner capo-båndet med flest åpne grep og lagrer låten med capo, slik at capo-siden viser originalakkord og grep side om side.",
      argsSchema: { om: hintSchema },
    },
    ({ om }) => ({
      messages: [
        {
          role: "user",
          content: { type: "text", text: capoPromptText(om) },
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

# ADR 0004: Originalfiler på Hetzner-volumet

- Status: Akseptert
- Dato: 2026-12-06
- Bygger på: [ADR 0001](0001-mcp-i-stedet-for-llm-import.md), [ADR 0003](0003-takter-i-seksjoner.md)

## Kontekst

Brukeren har en mappe med noter, rundt 170 MB og et par hundre filer, mest
digitale PDF-er (MuseScore og lignende) og noen bilder. Besifringen legges inn
som takter (ADR 0003). Originalfila skal lagres uendret ved siden av, så
melodien, hoppetegnene og alt annet som ikke er tatt med fortsatt finnes. Filene
skal ligge trygt og varig, og Claude Code på brukerens maskin skal kunne laste
dem opp mens den legger inn låtene.

### Alternativer vi vurderte

| Alternativ | Vurdering |
| --- | --- |
| `bytea` i PostgreSQL | Enkelt og transaksjonelt, men gjør databasen og hver `pg_dump` 170 MB større, og hver backup kopierer alt på nytt |
| Objektlagring (R2, S3) | Varig og billig, men en ny tjeneste med nøkler, kostnader og egen backup, for noen hundre filer |
| Hetzner-volumet | 10 GB som allerede er betalt for og står ubrukt. Ligger utenfor serverens rotdisk og kan flyttes til en ny server. Backup med rsync kopierer bare nye filer |

Vi valgte volumet.

## Beslutninger

### Lagring

- Filene ligger i `JAZZE_FILES_DIR`. I produksjon er det
  `/mnt/HC_Volume_105117206/jazze-files` på serveren, montert som
  `/data/files` i containeren. Lokalt brukes `apps/web/.data/files` hvis
  variabelen ikke er satt. I produksjon må den være satt, ellers feiler
  opplasting med en tydelig melding.
- **Innholdsadressert:** fila heter det samme som SHA-256 av innholdet,
  `<de to første tegnene>/<sha256>`, og endres aldri. Samme fil lastet opp to
  ganger lagres én gang. En backup trenger bare å kopiere nye navn.
- Skrives til et midlertidig navn, synkes til disk og får det endelige navnet
  med `rename`, så et krasj aldri gir en halvskrevet fil.
- Fila skrives før raden. Et krasj imellom gir en fil uten rad, som
  oppryddingen fjerner. Det blir aldri en rad uten fil.
- **Lås per fil:** å lage en rad og å slette en fil uten rader tar samme
  Postgres-lås for sha256-en (`pg_advisory_xact_lock`). Uten den kunne en
  sletting av siste rad og en opplasting av de samme bytene til en annen låt
  krysse hverandre, og den nye raden pekte på en slettet fil.
- **Rader:** `song_files` (låt, sha256, filnavn, type, størrelse, kilde, hvem
  som lastet opp). En låt kan ha samme fil bare én gang, og maks 20 filer.
  Raden slettes med låten.
- **Opprydding:** når en rad slettes, slettes fila hvis ingen annen rad bruker
  den. I tillegg fjerner den jevnlige oppryddingen (samme timer som MCP-oppryddingen)
  filer uten rad og gamle midlertidige filer som er eldre enn ett døgn, og
  utløpte opplastingslenker.

### Filtyper

PDF, JPEG, PNG, WebP, GIF, TIFF og HEIC, opptil 50 MB per fil. Typen leses fra
innholdet (magiske bytes). Filnavnet og typen klienten oppgir brukes ikke. Fila
lagres uendret og konverteres ikke til PDF: originalen er poenget, og nettleseren
viser PDF og vanlige bilder direkte.

### Tilgang følger låten

- Den som kan se låten, kan se og laste ned filene.
- Den som kan endre låten, kan laste opp og slette filer.
- Filer serveres fra `GET /api/song-files/:id` med innloggingen. Svaret har
  `X-Content-Type-Options: nosniff`, en `Content-Disposition` med filnavnet
  og sha256 som ETag. `Cache-Control: private, no-cache`: bytene endres
  aldri, men tilgangen kan endres, så nettleseren må spørre hver gang. En
  uendret fil koster da bare et 304-svar.
- Opplasting fra nettleseren (`POST /api/songs/:id/files`) og sletting krever
  samme Origin.

### Opplastingslenker for Claude Code og MCP

Et MCP-verktøy tar JSON. En PDF som base64 i et verktøykall ville fylt
konteksten til assistenten. Derfor gjør vi som home-inventory (deres ADR 0011):

- `create-song-file-upload-link` gir en URL med et token. Claude Code laster
  opp med `curl -sS -F file=@"note.pdf" <url>`.
- Tokenet er 256 tilfeldige bit og vises én gang. Bare hashen lagres. Lenken
  gjelder i 30 minutter, for maks 20 filer og bare for én låt.
- `/api/upload-links/` er åpen i `proxy.ts`. Tokenet er legitimasjonen.
  Det sjekkes før kroppen leses, så et ugyldig token koster ingenting.
- Hver fil lagres som brukeren som laget lenken, gjennom samme tjeneste som
  nettappen. Har brukeren mistet tilgang til låten, virker ikke lenken lenger.
- `get-song` lister filene. `delete-song-file` sletter én etter at brukeren har
  bekreftet det. Promptet `importer-mappe` beskriver hvordan en hel mappe legges
  inn. Serverversjonen er 0.3.0.

### Server og backup

- Volumet monteres i containeren med `create_host_path: false`. Volumet står med
  `nofail` i fstab. Hvis det ikke er montert, starter ikke Jazze. Uten den
  innstillingen ville Docker laget en tom mappe på rotdisken, og filene ville
  havnet der uten at noen merket det.
- Mappa eies av uid 1000 (`node` i containeren).
- Backup-skriptet på laptopen henter filene med `rsync` ved siden av
  databasedumpen.
- `proxyClientMaxBodySize` er 110 MB, så en forespørsel med flere filer kommer
  forbi proxyen. Selve grensen er 100 MB per forespørsel og 50 MB per fil.
  Bytene telles mens de leses, så en opplasting uten `Content-Length` stoppes
  også ved grensen (413).

## Konsekvenser

- Databasen holder seg liten. Filene ligger på volumet og i backupen på
  laptopen.
- Én server og én replika er en forutsetning. Flere replikaer ville trengt
  delt lagring, for eksempel objektlagring bak samme grensesnitt
  (`storage.ts`).
- En PDF med flere låter må deles før opplasting, eller lastes opp til hver låt.
  Siden filene er innholdsadressert, lagres den da bare én gang.
- Senere kan filene brukes til notegjenkjenning eller eksport, uten å endre
  lagringen.

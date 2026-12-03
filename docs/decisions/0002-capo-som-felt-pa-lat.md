# ADR 0002: Capo som felt på låt, og en egen capo-side

- Status: Akseptert
- Dato: 2026-12-03

## Kontekst

En gitarist som foretrekker åpne grep bruker capo når en låt står i en toneart
med mange ♭ eller ♯. Fm med capo på 1. bånd spilles som et Em-grep. Brukeren
vil ta bilde av en note, la en assistent lese den gjennom MCP og så se
originalakkorden og grepet side om side, med capo der flest akkorder kan tas
uten barré.

## Beslutninger

### Capo er et felt på låt, ikke en egen type

En note med akkorder *er* en låt i Jazze: seksjoner, arrangement, deling og
MCP-verktøyene finnes allerede. `songs.capo` (heltall 0–12 eller null) sier
hvilket bånd låten spilles med. Akkordene lagres alltid slik de står i noten
(klingende toner). Grepene regnes ut ved visning og lagres aldri, så en endret
akkord eller capo aldri gir utdaterte grep.

### Capo-motoren ligger i `@repo/voicings`

`planCapo` gir alle capo-bånd fra 0 til 9 (maks 12) en kostnad per spilt
akkord (åpent 0, liten barré 0,5, barré 3, forenkling og utelatt skråstrekbass
gir tillegg) og et lite tillegg per bånd, slik at like gode valg havner nær
sadelen. Grepene kommer fra et kuratert bibliotek av åpne grep (`open-shapes.ts`,
der hvert grep testes mot akkordens toner). Ellers brukes flyttbare
barrégrep. Motoren er ren TypeScript og deles av web-siden og MCP.

### Egen side, samme tilgang som Blekker

`/capo` er en gitaristvisning av låtene på Blekker. Siden og MCP-domenet
`songs` følger derfor samme sidetilgang (`charts`), og det trengs ingen ny
side-ID som grupper må slå på.

### MCP

- `suggest-capo` (teoriverktøy, ingen scope) tar akkordlinjer og gir anbefalt
  capo, grepet per akkord, linjene skrevet om til grep og rangeringen av alle
  bånd.
- `create-song`, `update-song` og `get-song` har `capo`.
- Prompten `capo-fra-note` beskriver hele jobben fra bilde til lagret låt.

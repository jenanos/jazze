# ADR 0003: Takter i seksjoner, og arrangement med merknader

- Status: Akseptert
- Dato: 2026-12-06
- Bygger på: [ADR 0001](0001-mcp-i-stedet-for-llm-import.md), [ADR 0002](0002-capo-som-felt-pa-lat.md)

## Kontekst

Brukeren vil bygge et bibliotek av noter (PDF og bilder). Besifringen skal
legges inn i Jazze, slik at låtene kan transponeres, få substitusjoner og
brukes til nye ting senere. Originalfilene lagres ved siden av (egen ADR).

Hver seksjon lagret akkordene som tekstrader (`chordLines`): «C - G - Am», og
`degreeLines` med trinn ved siden av. Det mister mye av det som står i en
besifring:

- Ingen takter eller varighet. «C - G» kan være én akkord per takt, to i
  samme takt, eller C i tre takter og G i én.
- Ingen repriser, volter, tekst over taktene («belgspel-melodi», «hits»,
  «rit.») eller tempo.
- Taktartskifter lå som tekst midt i raden.
- Trinnene ble lagret ved siden av akkordene og kunne bli utdaterte.
- En merknad som bare gjelder én gjennomspilling («2. runde kick og gitar»)
  hadde ingen plass.

Arkene til brukeren er som regel skrevet som seksjoner med hopp (D.S., coda),
og av og til skrevet ut fra start til slutt.

### Standarder vi vurderte

| Format | Hva | Som lagringsformat |
| --- | --- | --- |
| MusicXML | Utvekslingsstandarden for noter; `<harmony>` beskriver akkorder | For tungt, bygd rundt noter. Egner seg som eksport og for notegjenkjenning senere |
| iReal Pro | Det de fleste bruker for akkordskjemaer: takter, repriser, volter, segno/coda | Riktige begreper, men en tilslørt URL-streng. Egner seg som import/eksport |
| ChordPro | Sangtekst med akkorder | Passer sanger med tekst, ikke taktbaserte skjemaer |

Ingen av dem passer som det vi lagrer. Vi lager et eget lite format som bruker
begrepene fra iReal Pro og MusicXML, slik at eksport dit kan skrives senere uten
at noe går tapt.

## Beslutninger

### Seksjoner og arrangement består

Brukeren lager arrangementer av seksjoner, så en låt er fortsatt seksjoner pluss
en spillerekkefølge. Det som er nytt er innholdet i en seksjon og elementene i
arrangementet.

- **Et ark skrevet ut fra start til slutt** gjøres om til unike seksjoner
  pluss arrangement. En seksjon som spilles med andre takter (et
  breakdown-vers) blir en egen seksjon.
- **D.S., D.C. og coda** løses opp i arrangementet. Hoppetegnene står fortsatt i
  originalfila.
- **Repriser og volter inne i en seksjon** ligger i taktene.

### `sections.chart`: takter som versjonert JSON

`Chart` i `@repo/theory` (`chart.ts`):

```ts
{ version: 1, rows: ChartBar[][] }   // rader med takter, som på arket
ChartBar = {
  chords: { symbol: string; beat: number }[]  // akkorden som skrevet, startslag (fra 1)
  time?: "3/4"          // taktart fra og med denne takten
  repeatStart?, repeatEnd?, repeatTimes?   // |: :| x3
  ending?: 1            // volta som starter her
  simile?: true         // skrevet som % på arket
  text?: "rit."         // tekst over takten
}
```

- **Akkorden lagres slik den står på arket.** Hva den betyr (grunntone,
  kvalitet, trinn) regnes ut når den brukes. Da trengs ingen datamigrering
  for å få en bedre akkordparser.
- **En akkord varer** til neste akkord eller til takten slutter. Det er nok for
  besifring. Varighet ut over taktgrensen skrives som `%`.
- **Trinn lagres ikke.** Visningen og `analyze-chords` regner dem ut fra
  tonearten.
- **Klingende tonehøyde** gjelder som før (ADR 0002).
- **`songs.tempo`** (20–400) og **`songs.time_signature`** (null betyr 4/4) er
  nye felt. En seksjon starter i låtens taktart.
- **Melodien** lagres ikke. Den finnes i originalfila.
- **Akkordene må passe i takten.** En akkord på et slag takten ikke har, kan
  ikke skrives i notasjonen og ville gått tapt. Slike takter avvises
  (`chartMeterProblems`), og låtens taktart kan bare byttes når alle takter
  uten egen taktart passer i den nye.
- **En substitusjon i en takt** følges av %-taktene rett etter, så lagrede
  akkorder og notasjonen alltid sier det samme.

### Taktnotasjon: tekstformen av `Chart`

Folk og assistenter skriver taktene som tekst, én streng per rad. Den samme
notasjonen brukes i editoren og i MCP. `parseChartText` og `formatChartText`
går begge veier uten tap:

```
|: "belgspel-melodi" F | C . . Gm | B♭maj7 :| x2
| B♭ C D C/E | 3/4 F C F | 4/4 "rit." F |
```

- `|` skiller takter.
- Akkordene i en takt deler den likt. Med `.` er hvert tegn ett slag.
- `|:` og `:|` er reprisetegn, og `x3` betyr tre ganger i alt.
- `1.` og `2.` starter en volta.
- `3/4` endrer taktarten.
- `%` gjentar takten før.
- `N.C.` betyr ingen akkord.
- `"…"` er tekst over takten.

Feil som tre akkorder i 4/4 uten `.`, eller bindestrek mellom akkorder, avvises
med en melding som sier hvilken rad det gjelder.

### Arrangement: liste med elementer

`songs.arrangement` går fra `text[]` til JSON:
`[{ "section": "vers", "note"?: "2. runde kick og gitar" }]`. Migreringen
gjør om eksisterende rader og beholder rekkefølgen. API-er og MCP godtar
fortsatt en bar seksjons-ID.

### Overgang uten datamigrering i TypeScript

`chart` er null på seksjoner som ble lagret før denne endringen. Da leses de fra
`chord_lines`, der hver akkord blir én takt (`chartFromLegacyLines`). Ved neste
lagring skrives `chart`, og `chord_lines`/`degree_lines` tømmes. Kolonnene kan
fjernes i en senere migrering når ingen seksjoner har tomt `chart`.

### MCP (serverversjon 0.2.0)

- Seksjoner leses og skrives som `bars` (taktnotasjon). `chordLines` og
  `degreeLines` er fjernet fra verktøyene.
- `create-song` og `update-song` har `tempo` og `timeSignature`.
  `arrangement` tar ID-er eller `{ section, note }`.
- `analyze-chords`, `transpose-chords` og `suggest-capo` tar `bars`.
  Analysen gir trinnene i samme taktform («| ii7 | V7 | Imaj7 |»).
- Svarene på skriveverktøyene nevner akkorder Jazze ikke kan lese, så
  assistenten kan rette skrivemåten.
- Serverinstruksjonene og `importer-lat`/`capo-fra-note` forklarer notasjonen.

## Konsekvenser

- Charts viser et taktrutenett med akkorder på slagene, repriser, volter,
  taktart og tekst. Editoren skriver taktnotasjon og viser feil per rad.
  Arrangementet har en merknad per element.
- Capo-siden viser grep per takt. Innliming tar både taktnotasjon og det gamle
  formatet med «Fm - B♭m».
- Klienter som skrev `chordLines` via MCP må bruke `bars`. Webappen er den
  eneste andre klienten, og den er oppdatert.
- Eksport til iReal Pro, MusicXML eller ChordPro kan bygges på `Chart` senere.

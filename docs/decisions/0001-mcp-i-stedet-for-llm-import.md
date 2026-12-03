# ADR 0001: MCP i stedet for LLM-import

- Status: Akseptert
- Dato: 2026-12-03
- Forbilde: home-inventory, ADR 0001–0004 og 0008 (samme arkitektur)

## Kontekst

Låter og licks kom inn i Jazze gjennom LLM-import. Brukeren kopierte en prompt
til en chat-assistent sammen med en note eller et bilde, limte JSON-svaret
tilbake i «Ny låt» eller i lick-editoren, og appen tolket det. Det hadde tre
svakheter:

- Assistenten så aldri hva som fantes fra før, så duplikater og feil måtte
  ryddes for hånd.
- Konvensjonene (seksjonsnavn, taktarter, trinn, tabulatur) sto bare i
  promptteksten, og et svar som brøt dem ble avvist eller tolket feil.
- Assistenten kunne ikke rette, utvide eller bruke teorimotoren; alt var én
  vei og én gang.

home-inventory har allerede løst det samme med en MCP-server i webappen, en
OAuth 2.1-autorisasjonsserver og et applikasjonslag som web og MCP deler.

## Beslutninger

### LLM-importen er fjernet

«Importer med LLM» i `create-song-modal.tsx` og «LLM-import» i
`LickEditorPage.tsx` er slettet sammen med promptene, parserne og
`lickImportSchema`. Begge stedene står det nå en kort henvisning til
Innstillinger → «Tilkoblede apper».

| Import                                      | MCP                                                                                |
| ------------------------------------------- | ---------------------------------------------------------------------------------- |
| Kopier prompt + note → lim inn JSON for låt | Prompten `importer-lat` + `create-song` (alle seksjoner og arrangement i ett kall) |
| Kopier prompt → lim inn JSON for lick       | Prompten `importer-lick` + `create-lick`                                           |
| Rette en importert låt                      | `update-song`, `add-song-sections`, `update-song-section`, `delete-song-section`   |
| Trinn regnet ut av assistenten              | `analyze-chords` med samme motor som appen                                         |

Konvensjonene fra promptene står nå i serverinstruksjonene og i
verktøybeskrivelsene, så de gjelder hele samtalen og ikke bare én import.

### MCP i webappen, som i home-inventory

- Endepunkt `https://jazze.jenanos.xyz/api/mcp`, stateless Streamable HTTP
  (bare POST, JSON-svar).
- OAuth 2.1 i samme app: CIMD med DCR som reserve, PKCE S256, HS256 access
  tokens (30 min), opake refresh tokens som roteres med gjenbruksdeteksjon,
  samtykkeside, RFC 8414 og RFC 9728.
- Scopes per domene: `songs`, `licks` og `progressions`, hver med `:read` og
  `:write`. `*:write` gir også `*:read`.
- Skriving slås på per domene med `JAZZE_MCP_WRITE_DOMAINS`, og
  `JAZZE_MCP_ENABLED=false` er nødbryteren.
- Hvert skriveforsøk gir én rad i `mcp_audit_events`, uten input og data.
  Radene slettes etter 180 dager.

### Tilgang følger webappen

Jazze har ingen husstand. Tilgang styres av roller, grupper og synlighet:

- Et token får aldri mer enn brukeren har i webappen. Scopes begrenses på hver
  forespørsel til sidene gruppene åpner: `songs` → `charts`, `licks` → `licks`,
  `progressions` → `progressions`. Admin har alle sider.
- Lese: admin, eier, `shared`, eller medlem av låtens/lickens gruppe.
- Endre: admin, eier eller gruppemedlem.
- Slette og endre synlighet: eier eller admin.

### Felles applikasjonslag

`apps/web/app/lib/application` har tjenestene for låter, licks, lagrede
progresjoner og grupper. API-rutene og MCP-verktøyene kaller de samme
funksjonene med en `ApplicationContext`. Tilgang ligger i `where` i hver
spørring, og oppdateringer bruker optimistisk låsing med `expectedUpdatedAt`.

Konsekvenser for webappen:

- `/api/progressions` krevde ingen innlogging tidligere (proxyen sjekket bare
  at en cookie fantes). Nå krever den innlogging og siden `progressions`.
- Bare eier eller admin kan endre synligheten til en låt eller lick. Før kunne
  ethvert gruppemedlem gjøre det.
- `PUT /api/songs/[id]` sjekker nå at brukeren er medlem av gruppen låten deles
  med.
- Arrangementet valideres strengt bare fra MCP. Webeditoren lagrer hele låten
  automatisk, og eldre importerte låter kan ha arrangement-ID-er som ikke finnes.

### Ingen erstatt-alt-operasjon

MCP kan ikke erstatte alle seksjonene i en låt eller slette mange ting i ett
kall. Sletting skjer med `delete-song`, `delete-song-section`, `delete-lick`
og `delete-saved-progression`, som har `destructiveHint`, og
serverinstruksjonene ber assistenten bekrefte med brukeren først.
`tools/index.test.ts` låser listen over skriveverktøy.

## Følger

- Ny migrasjon `20261203120000_add_mcp_oauth_and_audit` (bare nye tabeller og
  enumer).
- Nye miljøvariabler `JAZZE_MCP_*`; se `docs/runbooks/mcp-oauth.md`.
- Rate limiting er prosesslokal og forutsetter én replika.

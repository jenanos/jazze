# Runbook: MCP OAuth i drift

Jazze har en MCP-server på `/api/mcp` med en OAuth 2.1-autorisasjonsserver i
samme app. Arkitekturen er den samme som i home-inventory; bakgrunnen står i
[ADR 0001](../decisions/0001-mcp-i-stedet-for-llm-import.md).

## Konfigurasjon

| Variabel                              | Påkrevd | Merknad                                                                                                                     |
| ------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------- |
| `JAZZE_MCP_OAUTH_SIGNING_SECRET`      | ja      | Minst 32 tegn, generert uavhengig av `AUTH_SECRET`                                                                          |
| `JAZZE_MCP_ISSUER`                    | ja      | Origin uten avsluttende skråstrek, f.eks. `https://jazze.jenanos.xyz`. HTTPS, unntatt IP-loopback (`http://127.0.0.1:3001`) |
| `JAZZE_MCP_ENABLED`                   | nei     | Nødbryter. `false` eller `0` slår av MCP og OAuth                                                                           |
| `JAZZE_MCP_ACCESS_TOKEN_TTL_SECONDS`  | nei     | 900–3600, standard 1800                                                                                                     |
| `JAZZE_MCP_REFRESH_TOKEN_TTL_SECONDS` | nei     | Maks 2592000 (30 dager), standard 30 dager                                                                                  |
| `JAZZE_MCP_CLOCK_SKEW_SECONDS`        | nei     | 0–60, standard 30                                                                                                           |
| `JAZZE_MCP_WRITE_DOMAINS`             | nei     | Domener som tar imot skriving: `songs,licks,progressions` eller `all`. Standard: ingen                                      |

```bash
openssl rand -hex 32   # signeringssecret
```

Konfigurasjonen leses én gang ved oppstart. Endres en variabel, må containeren
gjenskapes (`docker compose up -d jazze`); en ren image-oppdatering er ikke nok.
Mangler eller er konfigurasjonen ugyldig, svarer alle MCP- og OAuth-ruter `503`
mens resten av Jazze virker som før. Et ukjent domenenavn i
`JAZZE_MCP_WRITE_DOMAINS` gjør konfigurasjonen ugyldig, så en skrivefeil merkes.

## Første utrulling

1. Sett `JAZZE_MCP_*` i `.env` på serveren med `JAZZE_MCP_ENABLED=false`
   (se `.env.example` i hetzner-infra).
2. Rull ut. `docker-entrypoint.sh` kjører `prisma migrate deploy`, som legger til
   tabellene `mcp_oauth_*` og `mcp_audit_events`. Migrasjonen legger bare til.
3. Kontroller at discovery svarer `503` og at webappen virker.
4. Sett `JAZZE_MCP_ENABLED=true`, gjenskap containeren og test discovery (under).
5. Legg til `https://jazze.jenanos.xyz/api/mcp` som connector i Claude eller
   ChatGPT, godkjenn på samtykkesiden og kall `get-server-info`.
6. Slå på skriving (under).

**Rollback:** sett `JAZZE_MCP_ENABLED=false`. Tabellene kan stå; den gamle
koden bruker dem ikke.

## Lokal utvikling

Sett variablene i `apps/web/.env.local` (se `.env.local.example`). Issueren må
være `http://127.0.0.1:3001`, ikke `localhost`. Åpne appen på samme adresse når
du godkjenner, ellers finner ikke samtykkesiden innloggingscookien.

## Deaktivere og aktivere MCP

Sett `JAZZE_MCP_ENABLED=false` og gjenskap containeren. Da svarer `/api/mcp`,
`/api/oauth/*` og discovery-rutene `503`; webappen er upåvirket. Bare `false`
og `0` slår av.

Nødbryteren revokerer ingenting. Klienter, grants og refresh tokens overlever,
og et utstedt access token blir ikke ugyldig, det får bare `503`. Skal tilgang
trekkes tilbake, se «Revokere tilgang».

## Teste discovery og en forventet 401

```bash
BASE=https://jazze.jenanos.xyz

curl -s "$BASE/.well-known/oauth-protected-resource/api/mcp" | jq
curl -s "$BASE/.well-known/oauth-authorization-server" | jq

curl -si -X POST "$BASE/api/mcp" \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"ping"}' | head -20
```

Kontroller at `resource` er nøyaktig `$BASE/api/mcp`, at
`code_challenge_methods_supported` er `["S256"]`, og at det uautentiserte kallet
gir `401` med `WWW-Authenticate: Bearer realm="jazze-mcp", resource_metadata=…`.
Alle avvisningsgrunner gir samme melding; den faktiske står i loggen som
`reason`.

## Kontrollere MCP-flaten med et gyldig token

```bash
TOKEN=<access-token>
mcp() {
  curl -s -X POST "$BASE/api/mcp" \
    -H "authorization: Bearer $TOKEN" \
    -H 'content-type: application/json' \
    -H 'accept: application/json, text/event-stream' \
    -d "$1"
}
mcp '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | jq '.result.tools[].name'
mcp '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get-server-info","arguments":{}}}' \
  | jq '.result.structuredContent'
```

`get-server-info` viser `grantedScopes`, `availableDomains` og
`writableDomains`. Mangler et domene, er årsaken en av:

- Tokenet har ikke scopet: brukeren må godkjenne på nytt.
- Brukeren har ikke siden i webappen: `songs` krever `charts`, `licks` krever
  `licks`, `progressions` krever `progressions`. Scopes begrenses til sidene
  gruppene åpner på hver forespørsel, så endringer i en gruppe virker straks.
- Domenet er ikke slått på i `JAZZE_MCP_WRITE_DOMAINS` (gjelder bare skriving).

Teoriverktøyene (`get-diatonic-chords`, `analyze-chords`, `transpose-chords`
osv.) leser ingen brukerdata og krever bare et gyldig token.

## Slå på skriving

1. Kjør read-only en periode og følg med på `mcp.request`-loggen.
2. Sett `JAZZE_MCP_WRITE_DOMAINS=songs,licks` (eller `all`) og gjenskap
   containeren.
3. Sjekk at discovery annonserer de nye scopene:
   `curl -s "$BASE/.well-known/oauth-protected-resource/api/mcp" | jq .scopes_supported`
4. Godkjenn klienten på nytt med skrivescopet, test en import med prompten
   `importer-lat`, og sjekk revisjonsloggen.

`progressions` er ett felles bibliotek for alle som bruker progresjonssiden;
slå det på bare hvis det er ønsket at assistenter kan lagre og slette der.
Å fjerne et domene fra listen virker umiddelbart for alle tokens.

## Revisjonslogg for endringer

Hvert skriveforsøk som passerte scope-sjekken gir én rad i `mcp_audit_events`,
uten input og data:

```sql
SELECT a.created_at, u.email, a.client_id, a.tool_name,
       a.resource_type, a.resource_id, a.outcome, a.correlation_id
FROM mcp_audit_events a
JOIN users u ON u.id = a.user_id
ORDER BY a.created_at DESC
LIMIT 50;
```

`correlation_id` er den samme som i `mcp.request`-loggen. Brukeren ser selv de
fem siste endringene per klient under Innstillinger → «Tilkoblede apper». Rader
eldre enn 180 dager slettes automatisk. `"event":"mcp.audit_failed"` i loggen
betyr at en endring ble utført uten å bli revidert; det skal undersøkes.

Ved en uønsket endring: finn radene, trekk tilbake klientens tilgang (eller slå
av domenet), og rett dataene i webappen. Loggen har ingen før-kopi; den gamle
verdien må hentes fra backup.

## Se klienter og grants

```sql
SELECT id, name, registration_source, status, created_at, last_used_at
FROM mcp_oauth_clients ORDER BY created_at DESC;

SELECT g.id, u.email, c.name AS client, g.scopes, g.created_at, g.last_used_at
FROM mcp_oauth_grants g
JOIN users u ON u.id = g.user_id
JOIN mcp_oauth_clients c ON c.id = g.client_id
WHERE g.revoked_at IS NULL
ORDER BY g.created_at DESC;
```

Ingen tabell inneholder tokenverdier, bare HMAC-hasher.

## Revokere tilgang

**Normalveien:** Innstillinger → «Tilkoblede apper» → «Trekk tilbake». Det
stopper fornying umiddelbart.

**Alle klienter, administrativt:**

```sql
UPDATE mcp_oauth_refresh_tokens SET revoked_at = now() WHERE revoked_at IS NULL;
UPDATE mcp_oauth_grants SET revoked_at = now() WHERE revoked_at IS NULL;
UPDATE mcp_oauth_clients SET status = 'REVOKED', revoked_at = now() WHERE status = 'ACTIVE';
```

Revokering stopper fornying. Et utstedt access token lever til det utløper
(maks `JAZZE_MCP_ACCESS_TOKEN_TTL_SECONDS`). Trengs umiddelbar effekt, roter
signeringssecreten.

## Rotere signeringssecreten

Secreten signerer access tokens, hasher opake tokens og lager CSRF-tokenet på
samtykkesiden, så rotasjon invaliderer alt samtidig.

1. Generer en ny secret, oppdater `.env` og gjenskap containeren.
2. Rydd rader som ikke lenger kan leses:

   ```sql
   DELETE FROM mcp_oauth_authorization_requests;
   DELETE FROM mcp_oauth_authorization_codes;
   UPDATE mcp_oauth_refresh_tokens SET revoked_at = now() WHERE revoked_at IS NULL;
   ```

3. Brukerne må godkjenne klientene på nytt. Klientregistreringene overlever.

## Opprydding

`app/lib/mcp/cleanup.ts`, startet fra `instrumentation.ts`, kjører ett minutt
etter oppstart og deretter hver sjette time. Den sletter utløpte
authorization requests og codes, gamle konsumerte og revokerte refresh tokens,
ubrukte klientregistreringer og revisjonsrader eldre enn 180 dager. Hver
kjøring logger `"event":"mcp.cleanup"`; `mcp.cleanup_failed` eller ingen linje
på et døgn betyr at jobben ikke kjører.

## Feilsøking

| Symptom                                                       | Sannsynlig årsak                                                                                                                                                        |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Discovery gir `503`                                           | Konfigurasjonen mangler eller er ugyldig (sjekk stavemåten i `JAZZE_MCP_WRITE_DOMAINS`), eller `JAZZE_MCP_ENABLED` er av                                                |
| `invalid_request` på authorize med `resource`                 | `JAZZE_MCP_ISSUER` matcher ikke domenet klienten kaller                                                                                                                 |
| Access token avvises som `expired` rett etter utstedelse      | Feil klokke på verten                                                                                                                                                   |
| Access token avvises som `audience-mismatch`                  | Issuer ble endret etter at tokenet ble utstedt                                                                                                                          |
| `invalid_client`                                              | Klienten er tilbakekalt, DCR-registreringen utløp ubrukt, eller CIMD-dokumentet er utilgjengelig                                                                        |
| «Forespørselen ble avvist» på `/api/oauth/authorize/decision` | `origin-mismatch:null` i loggen: samtykkesiden sendes ikke med `Referrer-Policy: same-origin` (se `next.config.ts`). `csrf-mismatch`: to faner med hver sin forespørsel |
| `/api/mcp` gir `403` med `FORBIDDEN`                          | Tokenets bruker er slettet                                                                                                                                              |
| Et verktøy mangler i `tools/list`                             | Se «Kontrollere MCP-flaten»                                                                                                                                             |
| `CONFLICT` fra et oppdateringsverktøy                         | Noen endret låten eller licken etter at assistenten leste den. Assistenten skal lese på nytt                                                                            |

## Rate limiting

Grensene holdes i Node-prosessen og forutsetter én replika:

| Endepunkt                                                | Grense                                       |
| -------------------------------------------------------- | -------------------------------------------- |
| `/api/oauth/register`                                    | 5 per time per IP                            |
| `/api/oauth/authorize`, `/authorize/decision`, `/revoke` | 30 per 5 min per IP                          |
| `/api/oauth/token`                                       | 60 per 5 min per IP                          |
| `/api/mcp`                                               | 240 per min per IP og 120 per min per bruker |

Nøkkelen kommer fra `x-forwarded-for`, som Caddy setter. Et `429` har
`Retry-After`.

## Lese MCP-loggen

Hvert kall gir én JSON-linje med `"event":"mcp.request"`, `correlationId`,
`method`, `toolName`, `outcome`, `status`, `durationMs`, `responseBytes`,
`clientId` og `userId`. `correlationId` returneres også som `X-Correlation-Id`.
Loggen inneholder aldri tokens, verktøyargumenter eller resultater.

## Ved mistanke om tokenlekkasje

1. `JAZZE_MCP_ENABLED=false`, gjenskap containeren.
2. Revoker alt med SQL-en over, og roter signeringssecreten.
3. Se etter `refresh token reuse detected` og
   `authorization code replay detected` i loggen.
4. Slå på igjen etter verifikasjon, og be brukerne godkjenne klientene på nytt.

## Backup

Tabellene `mcp_oauth_clients`, `mcp_oauth_grants`, `mcp_oauth_refresh_tokens`,
`mcp_oauth_authorization_requests`, `mcp_oauth_authorization_codes` og
`mcp_audit_events` må være med i databasebackupen. Etter restore av en backup
som er eldre enn en secret-rotasjon må refresh tokens ryddes som under
«Rotere signeringssecreten».

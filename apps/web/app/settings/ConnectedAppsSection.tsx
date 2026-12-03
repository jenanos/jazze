"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@repo/ui/button";
import { isMcpScope, MCP_SCOPE_DESCRIPTIONS } from "../lib/mcp/oauth/scopes";
import type { ConnectedApp } from "../lib/queries/connected-apps";

type ConnectedAppsResponse = {
  enabled: boolean;
  mcpUrl: string | null;
  apps: ConnectedApp[];
};

const dateFormatter = new Intl.DateTimeFormat("nb-NO", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function formatDate(value: string) {
  return dateFormatter.format(new Date(value));
}

function scopeLabel(scope: string) {
  return isMcpScope(scope) ? MCP_SCOPE_DESCRIPTIONS[scope].title : scope;
}

function outcomeLabel(outcome: string) {
  if (outcome === "success") return null;
  return outcome === "forbidden" || outcome === "not_found"
    ? "avvist"
    : "feilet";
}

/**
 * MCP clients (e.g. Claude or ChatGPT) the user has approved, with what they
 * may do and the last changes they made. Replaces the old copy-paste LLM
 * import: an assistant connected here can read and save songs and licks itself.
 */
export function ConnectedAppsSection() {
  const [data, setData] = useState<ConnectedAppsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingGrantId, setPendingGrantId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/connected-apps");
      if (!response.ok) throw new Error();
      setData((await response.json()) as ConnectedAppsResponse);
      setError(null);
    } catch {
      setError("Kunne ikke hente tilkoblede apper.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const revoke = async (app: ConnectedApp) => {
    if (
      !window.confirm(
        `Trekk tilbake tilgangen for «${app.clientName}»? Appen må godkjennes på nytt for å koble til igjen. Et allerede utstedt tilgangstoken virker til det utløper (maks 30 minutter).`,
      )
    ) {
      return;
    }

    setPendingGrantId(app.grantId);
    try {
      const response = await fetch(`/api/connected-apps/${app.grantId}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(body?.error ?? "Kunne ikke trekke tilbake tilgangen.");
      }
      await load();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Kunne ikke trekke tilbake tilgangen.",
      );
    } finally {
      setPendingGrantId(null);
    }
  };

  return (
    <section className="mt-6 rounded-xl border border-border bg-card/60 backdrop-blur-xl p-6">
      <h2 className="text-lg font-semibold text-foreground mb-1">
        Tilkoblede apper
      </h2>
      <p className="text-sm text-muted-foreground mb-4">
        Koble Jazze til en AI-assistent som Claude eller ChatGPT via MCP. Da kan
        assistenten lese låtene og lickene dine, legge inn nye fra noter, bilder
        og PDF-er, og bruke teorimotoren. Du godkjenner hver app og velger hva
        den får lov til.
      </p>

      {error && <p className="mb-4 text-sm text-destructive">{error}</p>}

      {!data ? (
        !error && <p className="text-sm text-muted-foreground">Laster...</p>
      ) : !data.enabled ? (
        <p className="text-sm text-muted-foreground">
          MCP er ikke aktivert på denne serveren.
        </p>
      ) : (
        <>
          <div className="mb-4 rounded-lg border border-border bg-card/40 p-3 text-sm">
            <div className="text-muted-foreground">
              Legg til som tilkobling (connector) i assistenten:
            </div>
            <code className="mt-1 block break-all font-mono text-xs text-foreground">
              {data.mcpUrl}
            </code>
          </div>

          {data.apps.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Ingen apper er koblet til kontoen din ennå.
            </p>
          ) : (
            <ul className="space-y-3">
              {data.apps.map((app) => (
                <li
                  key={app.grantId}
                  className="rounded-lg border border-border bg-card/40 p-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-2">
                      <div className="truncate font-medium text-foreground">
                        {app.clientName}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {app.scopes.map((scope) => (
                          <span
                            key={scope}
                            className="rounded-full border border-border bg-card/60 px-2 py-0.5 text-[11px] text-muted-foreground"
                          >
                            {scopeLabel(scope)}
                          </span>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Koblet til {formatDate(app.connectedAt)}
                        {app.lastUsedAt
                          ? ` · sist brukt ${formatDate(app.lastUsedAt)}`
                          : " · ikke brukt ennå"}
                      </p>
                      {app.recentChanges.length > 0 && (
                        <div className="space-y-1">
                          <p className="text-xs font-medium text-muted-foreground">
                            Siste endringer
                          </p>
                          <ul className="space-y-0.5 text-xs text-muted-foreground">
                            {app.recentChanges.map((change) => {
                              const label = outcomeLabel(change.outcome);
                              return (
                                <li
                                  key={change.id}
                                  className="flex flex-wrap gap-x-2"
                                >
                                  <span className="font-mono">
                                    {change.toolName}
                                  </span>
                                  <span>{formatDate(change.createdAt)}</span>
                                  {label && (
                                    <span className="text-destructive">
                                      {label}
                                    </span>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => revoke(app)}
                      disabled={pendingGrantId !== null}
                      className="shrink-0"
                    >
                      {pendingGrantId === app.grantId
                        ? "Trekker tilbake..."
                        : "Trekk tilbake"}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

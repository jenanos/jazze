"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileImage, FileText, Loader2, Trash2, Upload } from "lucide-react";

type SongFile = {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  url: string;
};

const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,image/gif,image/tiff,image/heic,.pdf,.jpg,.jpeg,.png,.webp,.heic,.tif,.tiff";
const MAX_FILE_BYTES = 50 * 1024 * 1024;

function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} kB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

async function errorText(response: Response) {
  try {
    const body = await response.json();
    return typeof body?.error === "string" ? body.error : `Feil ${response.status}`;
  } catch {
    return `Feil ${response.status}`;
  }
}

/**
 * The song's original sheet music (ADR 0004): the PDFs and images it was
 * written from, kept unchanged. Anyone who can see the song can open them;
 * anyone who can edit it can add and remove them.
 */
export function SongFiles({ songId, canEdit }: { songId: string; canEdit: boolean }) {
  const [files, setFiles] = useState<SongFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const response = await fetch(`/api/songs/${songId}/files`);
    if (!response.ok) throw new Error(await errorText(response));
    const body = (await response.json()) as { files: SongFile[] };
    setFiles(body.files);
  }, [songId]);

  useEffect(() => {
    load().catch((caught: Error) => setError(caught.message));
  }, [load]);

  const upload = async (selected: FileList | null) => {
    if (!selected || selected.length === 0) return;
    const tooBig = Array.from(selected).find((file) => file.size > MAX_FILE_BYTES);
    if (tooBig) {
      setError(`«${tooBig.name}» er for stor. Maks 50 MB per fil.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // One file per request, so one bad file does not stop the rest.
      const failures: string[] = [];
      for (const file of Array.from(selected)) {
        const form = new FormData();
        form.append("file", file);
        const response = await fetch(`/api/songs/${songId}/files`, { method: "POST", body: form });
        if (!response.ok) failures.push(`${file.name}: ${await errorText(response)}`);
      }
      await load();
      if (failures.length > 0) setError(failures.join(" "));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Opplastingen feilet.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const remove = async (file: SongFile) => {
    if (!window.confirm(`Slette «${file.fileName}»? Originalfila kan ikke hentes tilbake.`)) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/song-files/${file.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error(await errorText(response));
      setFiles((current) => current?.filter((item) => item.id !== file.id) ?? null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Kunne ikke slette fila.");
    } finally {
      setBusy(false);
    }
  };

  // Nothing to show and nothing to do: keep the page clean.
  if (!canEdit && files !== null && files.length === 0 && !error) return null;

  return (
    <section className="mt-6 rounded-md border border-border bg-card p-3" aria-label="Originalfiler">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Originalfiler</h3>
        {canEdit && (
          <>
            <input
              ref={input}
              type="file"
              multiple
              accept={ACCEPT}
              className="hidden"
              onChange={(event) => upload(event.target.files)}
              aria-label="Velg filer å laste opp"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => input.current?.click()}
              className="inline-flex items-center gap-1.5 rounded border border-border bg-muted px-2 py-1 text-xs text-foreground transition hover:bg-muted/80 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Upload className="h-3.5 w-3.5" aria-hidden />}
              Last opp
            </button>
          </>
        )}
      </div>

      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}

      {files === null && !error ? (
        <p className="mt-2 text-xs text-muted-foreground">Laster…</p>
      ) : files && files.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Ingen originalfiler ennå. Last opp noten låten er skrevet fra (PDF eller bilde).
        </p>
      ) : (
        <ul className="mt-2 flex flex-col divide-y divide-border">
          {files?.map((file) => {
            const Icon = file.mimeType === "application/pdf" ? FileText : FileImage;
            return (
              <li key={file.id} className="flex items-center gap-2 py-1.5 text-sm">
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <a
                  href={file.url}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate text-foreground hover:text-primary hover:underline"
                  title={file.fileName}
                >
                  {file.fileName}
                </a>
                <span className="shrink-0 text-xs text-muted-foreground">{formatSize(file.size)}</span>
                {canEdit && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => remove(file)}
                    className="shrink-0 rounded p-1 text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                    aria-label={`Slett ${file.fileName}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

import { prisma } from "@repo/db";
import { z } from "zod";

import { visibleWhere } from "../../application/access";
import { deleteSongFile } from "../../application/files/service";
import { createSongFileUploadLink } from "../../application/files/upload-links";
import { mcpConfig } from "../config";
import {
  CREATE_ANNOTATIONS,
  DELETE_ANNOTATIONS,
  defineWriteTool,
} from "./define";
import { idSchema, timestampSchema } from "./shared";

/**
 * Original files of a song (ADR 0004). A tool call carries JSON, and a PDF as
 * base64 would fill the assistant's context, so the bytes go over HTTP: the
 * assistant asks for an upload link and posts the file to it, e.g. with curl
 * from Claude Code.
 */

function absoluteUrl(path: string) {
  return mcpConfig.enabled ? `${mcpConfig.issuer}${path}` : path;
}

const createUploadLinkTool = defineWriteTool({
  name: "create-song-file-upload-link",
  scope: "songs:write",
  resourceType: "song",
  title: "Create upload link for original files",
  description:
    "Gives a short-lived link for uploading the original sheet music (PDF or image) of a song, so it is kept with the song unchanged. Use it after create-song when you have the file locally (Claude Code): `curl -sS -F file=@\"<path>\" <uploadUrl>`; several -F file=@… in one call are fine. In a chat without file access, give the user uploadUrl or tell them to upload in Jazze. The link works for 30 minutes and up to 20 files, for this song only. The same file uploaded twice is stored once.",
  inputSchema: { songId: idSchema },
  outputSchema: {
    songId: z.string(),
    uploadUrl: z
      .string()
      .describe("POST multipart/form-data with one or more «file» fields."),
    curlExample: z.string(),
    expiresAt: timestampSchema,
    maxFiles: z.number().int(),
  },
  annotations: CREATE_ANNOTATIONS,
  handler: async ({ songId }, session) => {
    const link = await createSongFileUploadLink(session.context, songId, {
      clientId: session.clientId,
    });
    const uploadUrl = absoluteUrl(`/api/upload-links/${link.token}`);
    return {
      structuredContent: {
        songId: link.songId,
        uploadUrl,
        curlExample: `curl -sS -F file=@"note.pdf" ${uploadUrl}`,
        expiresAt: link.expiresAt.toISOString(),
        maxFiles: link.maxFiles,
      },
      summary: `Opplastingslenke for «${link.songTitle}», gyldig til ${link.expiresAt.toISOString()} for ${link.maxFiles} filer.`,
      resourceId: link.songId,
    };
  },
});

const deleteSongFileTool = defineWriteTool({
  name: "delete-song-file",
  scope: "songs:write",
  resourceType: "song_file",
  title: "Delete original file",
  description:
    "Deletes one original file from a song (ids are in get-song's files). Only for a wrong or duplicate file, and only after the user has confirmed: the original cannot be recovered from Jazze afterwards.",
  inputSchema: { fileId: idSchema },
  outputSchema: { deletedFileId: z.string(), songId: z.string() },
  annotations: DELETE_ANNOTATIONS,
  handler: async ({ fileId }, session) => {
    const file = await prisma.songFile.findFirst({
      where: { id: fileId, song: visibleWhere(session.context) },
      select: { songId: true, fileName: true },
    });
    await deleteSongFile(session.context, fileId);
    return {
      structuredContent: { deletedFileId: fileId, songId: file?.songId ?? "" },
      summary: `Slettet ${file?.fileName ?? "filen"}.`,
      resourceId: fileId,
    };
  },
});

export const songFileWriteTools = [createUploadLinkTool, deleteSongFileTool];

import { randomUUID } from "crypto";
import { prisma } from "../../lib/prisma";
import { logger } from "../../utils/logger";
import { AppError } from "../../utils/errors";
import { env } from "../../config/env";
import { getEmbeddingProvider } from "../embeddings";
import { vectorLiteral } from "../embeddings/vector";
import { detectFile, type DetectedFile } from "../documents/fileValidation";
import { storage } from "../storage";
import { chunkParts } from "./chunker";
import { extractDocument } from "./extractDocument";

const MAX_CHUNKS = 250;

function publicError(error: unknown) {
  if (error instanceof AppError) return error.message;
  return "Document processing failed. Try again.";
}

async function markFailed(documentId: string, versionId: string, message: string) {
  await prisma.documentVersion.update({
    where: { id: versionId },
    data: { status: "FAILED", errorMessage: message },
  });
  const document = await prisma.document.findUnique({ where: { id: documentId } });
  if (!document) return;
  if (document.activeVersionId && document.activeVersionId !== versionId) {
    await prisma.document.update({
      where: { id: documentId },
      data: { status: "INDEXED", errorMessage: null },
    });
    return;
  }
  await prisma.document.update({
    where: { id: documentId },
    data: { status: "FAILED", errorMessage: message, activeVersionId: null },
  });
}

export async function processVersion(documentId: string, versionId: string) {
  try {
    await indexVersion(documentId, versionId);
  } catch (error) {
    logger.error({ err: error, documentId, versionId }, "document processing failed");
    await markFailed(documentId, versionId, publicError(error));
  }
}

async function indexVersion(documentId: string, versionId: string) {
  const version = await prisma.documentVersion.findUnique({
    where: { id: versionId },
    include: { document: true },
  });
  if (!version || version.documentId !== documentId) {
    throw new AppError(404, "Document version not found.", "NOT_FOUND");
  }

  const buffer = await storage.read(version.storageKey);
  const detected: DetectedFile = detectFile(buffer, version.storageKey);
  const extracted = await extractDocument(detected, buffer);
  const drafts = chunkParts(extracted.parts);
  if (drafts.length === 0) {
    throw new AppError(422, "No extractable text was found in this file.", "NO_TEXT");
  }
  if (drafts.length > MAX_CHUNKS) {
    throw new AppError(422, "This document is too long for the current processing limit.", "DOCUMENT_TOO_LONG");
  }

  let embeddings: number[][] | null = null;
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      embeddings = await getEmbeddingProvider().embed(drafts.map((draft) => draft.content));
      break;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
    }
  }
  if (!embeddings) throw lastError instanceof Error ? lastError : new Error("Embedding generation failed");
  if (embeddings.length !== drafts.length) {
    throw new Error("Embedding generation returned the wrong number of vectors");
  }

  const chunkIds = drafts.map(() => randomUUID());

  await prisma.$transaction(
    async (tx) => {
      await tx.documentChunk.deleteMany({ where: { documentVersionId: versionId } });
      await tx.documentChunk.createMany({
        data: drafts.map((draft, index) => ({
          id: chunkIds[index],
          documentVersionId: versionId,
          documentId,
          userId: version.document.userId,
          chunkIndex: index,
          content: draft.content,
          tokenCount: draft.tokenCount,
          pageNumber: draft.pageNumber,
          sectionHeading: draft.sectionHeading,
          metadata: {
            documentName: version.document.name,
            versionNumber: version.versionNumber,
            sourceType: detected.kind,
            sectionHeading: draft.sectionHeading,
          },
        })),
      });

      for (let index = 0; index < embeddings.length; index += 1) {
        const literal = vectorLiteral(embeddings[index]);
        await tx.$executeRaw`
          UPDATE "DocumentChunk"
          SET embedding = ${literal}::vector
          WHERE id = ${chunkIds[index]}::uuid
        `;
      }

      await tx.documentVersion.update({
        where: { id: versionId },
        data: {
          status: "INDEXED",
          errorMessage: null,
          pageCount: extracted.pageCount,
        },
      });

      await tx.document.update({
        where: { id: documentId },
        data: {
          activeVersionId: versionId,
          status: "INDEXED",
          errorMessage: null,
          storageKey: version.storageKey,
          mimeType: version.mimeType,
          fileSize: version.fileSize,
        },
      });
    },
    { timeout: 30_000 },
  );
}

export function scheduleIngestion(documentId: string, versionId: string) {
  // Blob uploads run on Vercel, which freezes the function after the response.
  // Index the file before the handler returns so the object is still readable.
  if (env.INGESTION_MODE === "sync" || env.BLOB_READ_WRITE_TOKEN.length > 0) {
    return processVersion(documentId, versionId);
  }
  setImmediate(() => {
    void processVersion(documentId, versionId);
  });
  return Promise.resolve();
}

export const ingestionInternals = { MAX_CHUNKS };
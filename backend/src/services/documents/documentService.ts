import { createHash, randomUUID } from "crypto";
import type { Document, DocumentStatus, DocumentVersion } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/errors";
import { asciiDownloadName, detectFile, safeDisplayName } from "./fileValidation";
import { storage } from "../storage/localStorage";
import { scheduleIngestion } from "../ingestion/ingestionService";
import { runPendingCleanups } from "../storage/cleanupService";

const documentInclude = {
  activeVersion: true,
  versions: {
    orderBy: { versionNumber: "desc" as const },
    take: 1,
  },
};

type DocumentRecord = Document & {
  activeVersion: DocumentVersion | null;
  versions: DocumentVersion[];
};

function sha256(buffer: Buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

export function presentDocument(document: DocumentRecord) {
  const latest = document.versions[0] ?? null;
  return {
    id: document.id,
    name: document.name,
    mimeType: document.mimeType,
    fileSize: document.fileSize,
    status: document.status,
    errorMessage: document.errorMessage,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
    activeVersion: document.activeVersion
      ? {
          id: document.activeVersion.id,
          versionNumber: document.activeVersion.versionNumber,
          status: document.activeVersion.status,
          pageCount: document.activeVersion.pageCount,
        }
      : null,
    latestVersion: latest
      ? {
          id: latest.id,
          versionNumber: latest.versionNumber,
          status: latest.status,
          errorMessage: latest.errorMessage,
        }
      : null,
  };
}

async function requireOwned(userId: string, documentId: string) {
  const document = await prisma.document.findFirst({
    where: { id: documentId, userId },
    include: documentInclude,
  });
  if (!document) throw new AppError(404, "Document not found.", "NOT_FOUND");
  return document;
}

export async function createFromUpload(userId: string, file: Express.Multer.File) {
  const detected = detectFile(file.buffer, file.originalname);
  const documentId = randomUUID();
  const versionId = randomUUID();
  const storageKey = `${userId}/${documentId}/${versionId}${detected.extension}`;

  await prisma.document.create({
    data: {
      id: documentId,
      userId,
      name: safeDisplayName(file.originalname),
      mimeType: detected.mime,
      fileSize: file.size,
      storageKey,
      status: "PROCESSING",
      versions: {
        create: {
          id: versionId,
          versionNumber: 1,
          checksum: sha256(file.buffer),
          storageKey,
          fileSize: file.size,
          mimeType: detected.mime,
          status: "PROCESSING",
        },
      },
    },
  });

  try {
    await storage.save(storageKey, file.buffer);
  } catch {
    await prisma.document.update({ where: { id: documentId }, data: { activeVersionId: null } });
    await prisma.document.delete({ where: { id: documentId } });
    throw new AppError(500, "The file could not be stored.", "STORAGE_FAILED");
  }

  await scheduleIngestion(documentId, versionId);
  return presentDocument(await requireOwned(userId, documentId));
}

export async function listDocuments(userId: string, search?: string, status?: DocumentStatus) {
  const documents = await prisma.document.findMany({
    where: {
      userId,
      ...(status ? { status } : {}),
      ...(search
        ? {
            name: { contains: search.slice(0, 100), mode: "insensitive" },
          }
        : {}),
    },
    include: documentInclude,
    orderBy: { updatedAt: "desc" },
    take: 100,
  });
  return documents.map(presentDocument);
}

export async function getDocument(userId: string, documentId: string) {
  return presentDocument(await requireOwned(userId, documentId));
}

export async function listVersions(userId: string, documentId: string) {
  await requireOwned(userId, documentId);
  const versions = await prisma.documentVersion.findMany({
    where: { documentId, document: { userId } },
    orderBy: { versionNumber: "desc" },
  });
  return versions.map((version) => ({
    id: version.id,
    versionNumber: version.versionNumber,
    status: version.status,
    errorMessage: version.errorMessage,
    pageCount: version.pageCount,
    fileSize: version.fileSize,
    mimeType: version.mimeType,
    createdAt: version.createdAt,
    active: false,
  }));
}

export async function addVersion(userId: string, documentId: string, file: Express.Multer.File) {
  const document = await requireOwned(userId, documentId);
  const latest = await prisma.documentVersion.findFirst({
    where: { documentId },
    orderBy: { versionNumber: "desc" },
  });
  if (latest && (latest.status === "PROCESSING" || latest.status === "UPLOADING")) {
    throw new AppError(409, "A version is already processing.", "VERSION_IN_PROGRESS");
  }

  const detected = detectFile(file.buffer, file.originalname);
  const checksum = sha256(file.buffer);
  if (document.activeVersion) {
    const active = await prisma.documentVersion.findFirst({
      where: { id: document.activeVersion.id, documentId },
    });
    if (active?.checksum === checksum) {
      throw new AppError(409, "This file matches the active version.", "DUPLICATE_VERSION");
    }
  }

  const versionId = randomUUID();
  const storageKey = `${userId}/${documentId}/${versionId}${detected.extension}`;
  await prisma.documentVersion.create({
    data: {
      id: versionId,
      documentId,
      versionNumber: (latest?.versionNumber ?? 0) + 1,
      checksum,
      storageKey,
      fileSize: file.size,
      mimeType: detected.mime,
      status: "PROCESSING",
    },
  });

  try {
    await storage.save(storageKey, file.buffer);
  } catch {
    await prisma.documentVersion.update({
      where: { id: versionId },
      data: { status: "FAILED", errorMessage: "The file could not be stored." },
    });
    throw new AppError(500, "The file could not be stored.", "STORAGE_FAILED");
  }

  await scheduleIngestion(documentId, versionId);
  return presentDocument(await requireOwned(userId, documentId));
}

export async function getPreview(userId: string, documentId: string) {
  const document = await requireOwned(userId, documentId);
  if (!document.activeVersionId) {
    return { document: presentDocument(document), version: null, chunks: [] };
  }

  const version = await prisma.documentVersion.findFirst({
    where: { id: document.activeVersionId, documentId, document: { userId } },
  });
  const chunks = await prisma.documentChunk.findMany({
    where: { documentVersionId: document.activeVersionId, documentId, userId },
    orderBy: { chunkIndex: "asc" },
    select: {
      id: true,
      chunkIndex: true,
      content: true,
      pageNumber: true,
      sectionHeading: true,
      tokenCount: true,
    },
  });

  return {
    document: presentDocument(document),
    version: version
      ? {
          id: version.id,
          versionNumber: version.versionNumber,
          status: version.status,
          pageCount: version.pageCount,
        }
      : null,
    chunks,
  };
}

export async function readOriginalFile(userId: string, documentId: string) {
  const document = await requireOwned(userId, documentId);
  const data = await storage.read(document.storageKey);
  return {
    data,
    mimeType: document.mimeType,
    filename: asciiDownloadName(document.name),
  };
}

export async function deleteDocument(userId: string, documentId: string) {
  const document = await prisma.document.findFirst({
    where: { id: documentId, userId },
    include: { versions: { select: { storageKey: true } } },
  });
  if (!document) throw new AppError(404, "Document not found.", "NOT_FOUND");

  const keys = [...new Set([document.storageKey, ...document.versions.map((version) => version.storageKey)])];
  await prisma.$transaction(async (tx) => {
    await tx.document.update({ where: { id: documentId }, data: { activeVersionId: null } });
    await tx.storageCleanup.createMany({ data: keys.map((storageKey) => ({ storageKey })) });
    await tx.document.delete({ where: { id: documentId } });
  });

  const cleanup = await runPendingCleanups();
  if (cleanup.failed.length > 0) {
    throw new AppError(
      500,
      "The document was removed from search, but file cleanup did not finish. It will be retried.",
      "CLEANUP_INCOMPLETE",
    );
  }
}

export async function dashboardStats(userId: string) {
  const [documentCount, indexedCount, failedCount, conversationCount, processingCount, recentDocuments, recentConversations] =
    await Promise.all([
      prisma.document.count({ where: { userId } }),
      prisma.document.count({ where: { userId, status: "INDEXED" } }),
      prisma.document.count({ where: { userId, status: "FAILED" } }),
      prisma.conversation.count({ where: { userId } }),
      prisma.documentVersion.count({
        where: { status: { in: ["PROCESSING", "UPLOADING"] }, document: { userId } },
      }),
      prisma.document.findMany({
        where: { userId },
        include: documentInclude,
        orderBy: { updatedAt: "desc" },
        take: 5,
      }),
      prisma.conversation.findMany({
        where: { userId },
        orderBy: { updatedAt: "desc" },
        take: 5,
        select: { id: true, title: true, updatedAt: true },
      }),
    ]);

  return {
    documentCount,
    indexedCount,
    processingCount,
    failedCount,
    conversationCount,
    recentDocuments: recentDocuments.map(presentDocument),
    recentConversations,
  };
}

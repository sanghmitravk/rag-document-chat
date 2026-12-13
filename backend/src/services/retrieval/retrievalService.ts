import { Prisma } from "@prisma/client";
import { env } from "../../config/env";
import { prisma } from "../../lib/prisma";
import { vectorLiteral } from "../embeddings/vector";
import { keywordSearchQuery } from "./contentWords";

export type RetrievedChunk = {
  id: string;
  content: string;
  pageNumber: number | null;
  chunkIndex: number;
  documentId: string;
  documentVersionId: string;
  documentName: string;
  versionNumber: number;
  sectionHeading: string | null;
  similarity: number;
  keywordRank: number;
};

type SearchRow = {
  id: string;
  content: string;
  pageNumber: number | null;
  chunkIndex: number;
  documentId: string;
  documentVersionId: string;
  documentName: string;
  versionNumber: number;
  sectionHeading: string | null;
  similarity?: number | string | null;
  keywordRank?: number | string | null;
};

type ScoredChunk = RetrievedChunk & { score: number };

function scopeFilter(documentIds?: string[]) {
  if (!documentIds || documentIds.length === 0) return Prisma.empty;
  return Prisma.sql`AND c."documentId" IN (${Prisma.join(documentIds.map((id) => Prisma.sql`${id}::uuid`))})`;
}

function toChunk(row: SearchRow, similarity: number, keywordRank: number): RetrievedChunk {
  return {
    id: row.id,
    content: row.content,
    pageNumber: row.pageNumber,
    chunkIndex: row.chunkIndex,
    documentId: row.documentId,
    documentVersionId: row.documentVersionId,
    documentName: row.documentName,
    versionNumber: Number(row.versionNumber),
    sectionHeading: row.sectionHeading,
    similarity,
    keywordRank,
  };
}

export async function retrieveChunks(input: {
  userId: string;
  query: string;
  queryEmbedding: number[];
  documentIds?: string[];
  limit?: number;
}) {
  const limit = Math.min(Math.max(input.limit ?? env.RAG_TOP_K, 1), 20);
  const candidateLimit = Math.max(limit * 3, 12);
  const filter = scopeFilter(input.documentIds);
  const literal = vectorLiteral(input.queryEmbedding);
  const keyword = keywordSearchQuery(input.query);
  const tsquery =
    keyword.mode === "or"
      ? Prisma.sql`websearch_to_tsquery('english', ${keyword.text})`
      : Prisma.sql`plainto_tsquery('english', ${keyword.text})`;

  const vectorRows = await prisma.$queryRaw<SearchRow[]>`
    SELECT
      c.id,
      c.content,
      c."pageNumber",
      c."chunkIndex",
      c."documentId",
      c."documentVersionId",
      c."sectionHeading",
      d.name AS "documentName",
      v."versionNumber" AS "versionNumber",
      1 - (c.embedding <=> ${literal}::vector) AS similarity
    FROM "DocumentChunk" c
    INNER JOIN "Document" d ON d.id = c."documentId"
    INNER JOIN "DocumentVersion" v ON v.id = c."documentVersionId"
    WHERE c."userId" = ${input.userId}::uuid
      AND d."userId" = ${input.userId}::uuid
      AND d.status = 'INDEXED'::"DocumentStatus"
      AND v.status = 'INDEXED'::"DocumentStatus"
      AND d."activeVersionId" = c."documentVersionId"
      AND c.embedding IS NOT NULL
      ${filter}
    ORDER BY c.embedding <=> ${literal}::vector
    LIMIT ${candidateLimit}
  `;

  const keywordRows = await prisma.$queryRaw<SearchRow[]>`
    SELECT
      c.id,
      c.content,
      c."pageNumber",
      c."chunkIndex",
      c."documentId",
      c."documentVersionId",
      c."sectionHeading",
      d.name AS "documentName",
      v."versionNumber" AS "versionNumber",
      ts_rank_cd(to_tsvector('english', c.content), ${tsquery}) AS "keywordRank"
    FROM "DocumentChunk" c
    INNER JOIN "Document" d ON d.id = c."documentId"
    INNER JOIN "DocumentVersion" v ON v.id = c."documentVersionId"
    WHERE c."userId" = ${input.userId}::uuid
      AND d."userId" = ${input.userId}::uuid
      AND d.status = 'INDEXED'::"DocumentStatus"
      AND v.status = 'INDEXED'::"DocumentStatus"
      AND d."activeVersionId" = c."documentVersionId"
      AND to_tsvector('english', c.content) @@ ${tsquery}
      ${filter}
    ORDER BY "keywordRank" DESC
    LIMIT ${candidateLimit}
  `;

  const fused = new Map<string, ScoredChunk>();
  const rrfK = 60;

  vectorRows.forEach((row, index) => {
    const similarity = Number(row.similarity ?? 0);
    fused.set(row.id, {
      ...toChunk(row, similarity, 0),
      score: 1 / (rrfK + index + 1),
    });
  });

  keywordRows.forEach((row, index) => {
    const keywordRank = Number(row.keywordRank ?? 0);
    const score = 1 / (rrfK + index + 1);
    const existing = fused.get(row.id);
    if (existing) {
      existing.keywordRank = keywordRank;
      existing.score += score;
      return;
    }
    fused.set(row.id, { ...toChunk(row, 0, keywordRank), score });
  });

  return [...fused.values()]
    .filter((item) => item.similarity >= env.RAG_MIN_SIMILARITY || item.keywordRank > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, limit)
    .map(({ score: _score, ...item }) => item);
}

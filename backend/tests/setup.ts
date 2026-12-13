import fs from "fs/promises";
import { afterAll, beforeEach } from "vitest";
import { env } from "../src/config/env";
import { prisma } from "../src/lib/prisma";

beforeEach(async () => {
  await prisma.$executeRawUnsafe(`UPDATE "Document" SET "activeVersionId" = NULL`);
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "MessageCitation",
      "Message",
      "ConversationDocument",
      "Conversation",
      "DocumentChunk",
      "StorageCleanup",
      "DocumentVersion",
      "Document",
      "User"
    CASCADE
  `);
  await fs.rm(env.STORAGE_PATH, { recursive: true, force: true });
});

afterAll(async () => {
  await prisma.$disconnect();
});

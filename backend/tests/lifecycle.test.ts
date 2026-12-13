import fs from "fs/promises";
import { describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";
import { env } from "../src/config/env";
import { INSUFFICIENT_ANSWER } from "../src/services/rag/prompt";
import { retrieveChunks } from "../src/services/retrieval/retrievalService";
import { basisVector } from "../src/services/embeddings/vector";
import { LocalFileStorage } from "../src/services/storage/localStorage";
import { registerUser, uploadText } from "./helpers";

describe("versioning and deletion", () => {
  it("activates a new version and stops retrieving the old one", async () => {
    const { agent, user } = await registerUser();
    const first = await uploadText(agent, "Policy.txt", "The notice period is 10 days.");
    expect(first.body.data.activeVersion.versionNumber).toBe(1);

    const second = await agent
      .post(`/api/documents/${first.body.data.id}/versions`)
      .attach("file", Buffer.from("The notice period is 45 days."), {
        filename: "Policy.txt",
        contentType: "text/plain",
      });
    expect(second.status).toBe(201);
    expect(second.body.data.status).toBe("INDEXED");
    expect(second.body.data.activeVersion.versionNumber).toBe(2);

    const conversation = await agent.post("/api/chat/conversations").send({});
    const answer = await agent.post(`/api/chat/conversations/${conversation.body.data.id}/messages`).send({
      content: "What is the notice period?",
    });
    expect(answer.body.data.assistantMessage.content).toContain("45 days");
    expect(answer.body.data.assistantMessage.content).not.toContain("10 days");
    expect(answer.body.data.assistantMessage.citations[0].versionNumber).toBe(2);

    const oldChunks = await prisma.documentChunk.count({
      where: { documentVersionId: first.body.data.activeVersion.id },
    });
    expect(oldChunks).toBeGreaterThan(0);
    const hits = await retrieveChunks({
      userId: user.id,
      query: "notice period",
      queryEmbedding: basisVector(3),
      documentIds: [first.body.data.id],
    });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((hit) => hit.versionNumber === 2)).toBe(true);
  });

  it("keeps the previous active version when replacement processing fails", async () => {
    const { agent, user } = await registerUser();
    const first = await uploadText(agent, "Policy.txt", "The notice period is 10 days.");
    const failed = await agent
      .post(`/api/documents/${first.body.data.id}/versions`)
      .attach("file", Buffer.from("%PDF-1.7\nnot a real pdf"), {
        filename: "Policy.pdf",
        contentType: "application/pdf",
      });
    expect(failed.status).toBe(201);
    expect(failed.body.data.status).toBe("INDEXED");
    expect(failed.body.data.activeVersion.versionNumber).toBe(1);
    expect(failed.body.data.latestVersion.status).toBe("FAILED");
    expect(failed.body.data.latestVersion.versionNumber).toBe(2);

    const conversation = await agent.post("/api/chat/conversations").send({});
    const answer = await agent.post(`/api/chat/conversations/${conversation.body.data.id}/messages`).send({
      content: "What is the notice period?",
    });
    expect(answer.body.data.assistantMessage.content).toContain("10 days");
    const hits = await retrieveChunks({
      userId: user.id,
      query: "notice period",
      queryEmbedding: basisVector(1),
    });
    expect(hits.every((hit) => hit.versionNumber === 1)).toBe(true);
  });

  it("removes files, chunks, embeddings, and future answers when a document is deleted", async () => {
    const { agent, user } = await registerUser();
    const uploaded = await uploadText(agent, "Private.txt", "The bonus pool is 12 percent.");
    const documentId = uploaded.body.data.id as string;
    const stored = await prisma.document.findUniqueOrThrow({ where: { id: documentId } });
    const conversation = await agent.post("/api/chat/conversations").send({});
    await agent.post(`/api/chat/conversations/${conversation.body.data.id}/messages`).send({
      content: "What is the bonus pool?",
    });

    const deleted = await agent.delete(`/api/documents/${documentId}`);
    expect(deleted.status).toBe(200);
    await expect(fs.access(`${env.STORAGE_PATH}/${stored.storageKey}`)).rejects.toThrow();
    expect(await prisma.documentChunk.count({ where: { documentId } })).toBe(0);
    expect(await prisma.messageCitation.count({ where: { documentId } })).toBe(0);
    const embedded = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*)::bigint AS count FROM "DocumentChunk" WHERE "documentId" = ${documentId}::uuid
    `;
    expect(Number(embedded[0].count)).toBe(0);

    const followUp = await agent.post(`/api/chat/conversations/${conversation.body.data.id}/messages`).send({
      content: "What is the bonus pool?",
    });
    expect(followUp.body.data.assistantMessage.content).toBe(INSUFFICIENT_ANSWER);
    const hits = await retrieveChunks({
      userId: user.id,
      query: "bonus pool",
      queryEmbedding: basisVector(2),
    });
    expect(hits).toEqual([]);
  });

  it("deletes a conversation and its messages and citations", async () => {
    const { agent } = await registerUser();
    const uploaded = await uploadText(agent, "Bonus.txt", "The bonus pool is 12 percent.");
    const created = await agent.post("/api/chat/conversations").send({ title: "Bonus question" });
    const conversationId = created.body.data.id as string;
    const answer = await agent.post(`/api/chat/conversations/${conversationId}/messages`).send({
      content: "What is the bonus pool?",
      documentIds: [uploaded.body.data.id],
    });
    expect(answer.status).toBe(201);
    const citationId = answer.body.data.assistantMessage.citations[0].id as string;

    const other = await registerUser("Grace Hopper");
    const forbidden = await other.agent.delete(`/api/chat/conversations/${conversationId}`);
    expect(forbidden.status).toBe(404);

    const deleted = await agent.delete(`/api/chat/conversations/${conversationId}`);
    expect(deleted.status).toBe(200);
    expect(await prisma.conversation.count({ where: { id: conversationId } })).toBe(0);
    expect(await prisma.message.count({ where: { conversationId } })).toBe(0);
    expect(await prisma.messageCitation.count({ where: { id: citationId } })).toBe(0);
    const missing = await agent.get(`/api/chat/conversations/${conversationId}`);
    expect(missing.status).toBe(404);
  });

  it("deletes the account and its documents", async () => {
    const { agent, email } = await registerUser();
    await uploadText(agent, "Notes.txt", "Account scoped note.");
    const removed = await agent.delete("/api/auth/account").send({ confirmEmail: email });
    expect(removed.status).toBe(200);
    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(401);
    expect(await prisma.user.count({ where: { email } })).toBe(0);
    expect(await prisma.document.count()).toBe(0);
  });

  it("rejects path traversal storage keys", () => {
    const files = new LocalFileStorage("/tmp/virallens-storage-test");
    expect(() => files.resolve("../secrets.txt")).toThrow();
    expect(() => files.resolve("/etc/passwd")).toThrow();
    expect(() => files.resolve("not-a-key")).toThrow();
  });
});

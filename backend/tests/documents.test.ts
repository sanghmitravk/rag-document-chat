import { describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";
import { makeDocx, makePdf, registerUser, uploadText } from "./helpers";

describe("documents", () => {
  it("uploads a text file, indexes it, and hides it from other users", async () => {
    const owner = await registerUser();
    const other = await registerUser("Other User");
    const uploaded = await uploadText(
      owner.agent,
      "policy.txt",
      "The payment terms are net 15 days from the invoice date.",
    );
    expect(uploaded.status).toBe(201);
    expect(uploaded.body.data.status).toBe("INDEXED");
    expect(uploaded.body.data.storageKey).toBeUndefined();

    const chunks = await prisma.documentChunk.count({
      where: { documentId: uploaded.body.data.id, userId: owner.user.id },
    });
    expect(chunks).toBeGreaterThan(0);
    const embedded = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*)::bigint AS count
      FROM "DocumentChunk"
      WHERE "documentId" = ${uploaded.body.data.id}::uuid
        AND embedding IS NOT NULL
    `;
    expect(Number(embedded[0].count)).toBe(chunks);

    const foreign = await other.agent.get(`/api/documents/${uploaded.body.data.id}`);
    expect(foreign.status).toBe(404);
    const foreignFile = await other.agent.get(`/api/documents/${uploaded.body.data.id}/file`);
    expect(foreignFile.status).toBe(404);
    const list = await other.agent.get("/api/documents");
    expect(list.body.data).toEqual([]);
  });

  it("indexes a real PDF and a DOCX file", async () => {
    const { agent } = await registerUser();
    const pdf = await makePdf("The termination notice period is 30 days written notice.");
    const pdfResponse = await agent
      .post("/api/documents/upload")
      .attach("file", pdf, { filename: "agreement.pdf", contentType: "application/pdf" });
    expect(pdfResponse.status).toBe(201);
    expect(pdfResponse.body.data.status).toBe("INDEXED");
    const preview = await agent.get(`/api/documents/${pdfResponse.body.data.id}/preview`);
    expect(preview.status).toBe(200);
    expect(preview.body.data.chunks[0].pageNumber).toBe(1);
    expect(preview.body.data.chunks[0].content).toContain("30 days");

    const docx = makeDocx("The retainer is payable within 15 days.");
    const docxResponse = await agent
      .post("/api/documents/upload")
      .attach("file", docx, {
        filename: "terms.docx",
        contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
    expect(docxResponse.status).toBe(201);
    expect(docxResponse.body.data.status).toBe("INDEXED");
  });

  it("rejects unsupported, mismatched, and oversized files", async () => {
    const { agent } = await registerUser();
    const unsupported = await agent
      .post("/api/documents/upload")
      .attach("file", Buffer.from("hello"), { filename: "virus.exe", contentType: "application/octet-stream" });
    expect(unsupported.status).toBe(400);

    const disguised = await agent
      .post("/api/documents/upload")
      .attach("file", Buffer.from("this is plain text"), { filename: "notes.pdf", contentType: "application/pdf" });
    expect(disguised.status).toBe(400);

    const oversized = await agent
      .post("/api/documents/upload")
      .attach("file", Buffer.alloc(200_001, 65), { filename: "big.txt", contentType: "text/plain" });
    expect(oversized.status).toBe(413);
  });

  it("marks a corrupt PDF as failed and stores no chunks", async () => {
    const { agent } = await registerUser();
    const response = await agent
      .post("/api/documents/upload")
      .attach("file", Buffer.from("%PDF-1.7\nthis is not a readable pdf"), {
        filename: "broken.pdf",
        contentType: "application/pdf",
      });
    expect(response.status).toBe(201);
    expect(response.body.data.status).toBe("FAILED");
    expect(response.body.data.activeVersion).toBeNull();
    const chunks = await prisma.documentChunk.count({ where: { documentId: response.body.data.id } });
    expect(chunks).toBe(0);
  });
});

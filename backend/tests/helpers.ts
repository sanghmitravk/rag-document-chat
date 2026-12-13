import { randomUUID } from "crypto";
import request from "supertest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { zipSync, strToU8 } from "fflate";
import { createApp } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { vectorLiteral } from "../src/services/embeddings/vector";

export const app = createApp();

export async function registerUser(name = "Ada Lovelace") {
  const email = `user-${randomUUID()}@example.com`;
  const password = "password123";
  const agent = request.agent(app);
  const response = await agent.post("/api/auth/register").send({ name, email, password });
  if (response.status !== 201) {
    throw new Error(`Registration failed: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return { agent, email, password, name, user: response.body.data as { id: string; email: string; name: string } };
}

export async function uploadText(agent: request.SuperAgentTest, filename: string, content: string) {
  const response = await agent
    .post("/api/documents/upload")
    .attach("file", Buffer.from(content), { filename, contentType: "text/plain" });
  return response;
}

export async function makePdf(text: string) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText(text, { x: 48, y: 720, size: 14, font });
  return Buffer.from(await pdf.save());
}

export function makeDocx(text: string) {
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body>
</w:document>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;
  const zipped = zipSync({
    "[Content_Types].xml": strToU8(contentTypes),
    "_rels/.rels": strToU8(rels),
    "word/document.xml": strToU8(documentXml),
  });
  return Buffer.from(zipped);
}

export async function seedOwnedChunk(input: {
  userId: string;
  name: string;
  content: string;
  embedding: number[];
  versionNumber?: number;
  active?: boolean;
  pageNumber?: number | null;
}) {
  const document = await prisma.document.create({
    data: {
      userId: input.userId,
      name: input.name,
      mimeType: "text/plain",
      fileSize: input.content.length,
      storageKey: `${input.userId}/${randomUUID()}/${randomUUID()}.txt`,
      status: input.active === false ? "PROCESSING" : "INDEXED",
    },
  });
  const version = await prisma.documentVersion.create({
    data: {
      documentId: document.id,
      versionNumber: input.versionNumber ?? 1,
      checksum: randomUUID(),
      storageKey: document.storageKey,
      fileSize: input.content.length,
      mimeType: "text/plain",
      status: "INDEXED",
      pageCount: input.pageNumber == null ? null : 1,
    },
  });
  const chunk = await prisma.documentChunk.create({
    data: {
      documentVersionId: version.id,
      documentId: document.id,
      userId: input.userId,
      chunkIndex: 0,
      content: input.content,
      tokenCount: 20,
      pageNumber: input.pageNumber ?? null,
      metadata: { documentName: input.name },
    },
  });
  await prisma.$executeRaw`
    UPDATE "DocumentChunk"
    SET embedding = ${vectorLiteral(input.embedding)}::vector
    WHERE id = ${chunk.id}::uuid
  `;
  if (input.active !== false) {
    await prisma.document.update({
      where: { id: document.id },
      data: { activeVersionId: version.id, status: "INDEXED" },
    });
  }
  return { document, version, chunk };
}

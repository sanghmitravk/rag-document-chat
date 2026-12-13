import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../utils/errors";
import { answerQuestion } from "../rag/ragService";

const titleSchema = z.string().trim().min(1).max(120);
const messageSchema = z.string().trim().min(2).max(4000);
const documentIdList = z.array(z.string().uuid()).max(50);

export const chatValidators = {
  createConversation: z.object({
    title: titleSchema.optional(),
    documentIds: documentIdList.optional(),
  }),
  updateConversation: z.object({
    title: titleSchema.optional(),
    documentIds: documentIdList.optional(),
  }),
  sendMessage: z.object({
    content: messageSchema,
    documentIds: documentIdList.optional(),
  }),
};

async function requireConversation(userId: string, conversationId: string) {
  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, userId },
    include: {
      documents: { select: { documentId: true } },
    },
  });
  if (!conversation) throw new AppError(404, "Conversation not found.", "NOT_FOUND");
  return conversation;
}

async function assertOwnedDocuments(userId: string, documentIds: string[]) {
  if (documentIds.length === 0) return;
  const found = await prisma.document.findMany({
    where: { userId, id: { in: documentIds } },
    select: { id: true },
  });
  if (found.length !== new Set(documentIds).size) {
    throw new AppError(404, "One or more documents were not found.", "NOT_FOUND");
  }
}

async function replaceDocuments(conversationId: string, documentIds: string[]) {
  await prisma.$transaction(async (tx) => {
    await tx.conversationDocument.deleteMany({ where: { conversationId } });
    if (documentIds.length > 0) {
      await tx.conversationDocument.createMany({
        data: documentIds.map((documentId) => ({ conversationId, documentId })),
      });
    }
  });
}

function presentCitation(citation: {
  id: string;
  chunkId: string | null;
  documentId: string;
  documentVersionId: string;
  documentName: string;
  versionNumber: number;
  pageNumber: number | null;
  excerpt: string;
}) {
  return citation;
}

function presentMessage(message: {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  createdAt: Date;
  citations: Array<{
    id: string;
    chunkId: string | null;
    documentId: string;
    documentVersionId: string;
    documentName: string;
    versionNumber: number;
    pageNumber: number | null;
    excerpt: string;
  }>;
}) {
  return {
    id: message.id,
    role: message.role,
    content: message.content,
    createdAt: message.createdAt,
    citations: message.citations.map(presentCitation),
  };
}

const messageInclude = {
  citations: { orderBy: { id: "asc" as const } },
};

export async function createConversation(userId: string, title: string | undefined, documentIds: string[] | undefined) {
  const ids = documentIds ?? [];
  await assertOwnedDocuments(userId, ids);
  const conversation = await prisma.conversation.create({
    data: {
      userId,
      title: title?.trim() || "New conversation",
      documents: {
        create: ids.map((documentId) => ({ documentId })),
      },
    },
    include: { documents: { select: { documentId: true } } },
  });
  return {
    id: conversation.id,
    title: conversation.title,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    documentIds: conversation.documents.map((link) => link.documentId),
  };
}

export async function listConversations(userId: string) {
  const conversations = await prisma.conversation.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    include: {
      documents: { select: { documentId: true } },
      messages: { orderBy: { createdAt: "desc" }, take: 1, select: { content: true, role: true } },
    },
  });
  return conversations.map((conversation) => ({
    id: conversation.id,
    title: conversation.title,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    documentIds: conversation.documents.map((link) => link.documentId),
    preview: conversation.messages[0]?.content ?? "",
  }));
}

export async function getConversation(userId: string, conversationId: string) {
  const conversation = await requireConversation(userId, conversationId);
  const messages = await prisma.message.findMany({
    where: { conversationId, conversation: { userId } },
    orderBy: { createdAt: "asc" },
    include: messageInclude,
  });
  return {
    id: conversation.id,
    title: conversation.title,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    documentIds: conversation.documents.map((link) => link.documentId),
    messages: messages.map(presentMessage),
  };
}

export async function updateConversation(
  userId: string,
  conversationId: string,
  input: { title?: string; documentIds?: string[] },
) {
  await requireConversation(userId, conversationId);
  if (input.documentIds) await assertOwnedDocuments(userId, input.documentIds);
  if (input.title) {
    await prisma.conversation.update({
      where: { id: conversationId },
      data: { title: input.title },
    });
  }
  if (input.documentIds) await replaceDocuments(conversationId, input.documentIds);
  return getConversation(userId, conversationId);
}

export async function deleteConversation(userId: string, conversationId: string) {
  const conversation = await requireConversation(userId, conversationId);
  await prisma.conversation.delete({ where: { id: conversation.id } });
}

export async function sendMessage(
  userId: string,
  conversationId: string,
  content: string,
  documentIds: string[] | undefined,
) {
  const conversation = await requireConversation(userId, conversationId);
  if (documentIds) {
    await assertOwnedDocuments(userId, documentIds);
    await replaceDocuments(conversationId, documentIds);
  }
  const activeScope = documentIds ?? conversation.documents.map((link) => link.documentId);
  const scopedIds = activeScope.length > 0 ? activeScope : undefined;

  const userMessage = await prisma.message.create({
    data: { conversationId, role: "USER", content },
    include: messageInclude,
  });

  try {
    const grounded = await answerQuestion({
      userId,
      question: content,
      documentIds: scopedIds,
    });

    const assistantMessage = await prisma.message.create({
      data: {
        conversationId,
        role: "ASSISTANT",
        content: grounded.answer,
        citations: {
          create: grounded.citations.map((citation) => ({
            chunkId: citation.chunkId,
            documentId: citation.documentId,
            documentVersionId: citation.documentVersionId,
            documentName: citation.documentName,
            versionNumber: citation.versionNumber,
            pageNumber: citation.pageNumber,
            excerpt: citation.excerpt,
          })),
        },
      },
      include: messageInclude,
    });

    const title = conversation.title === "New conversation" ? content.replace(/\s+/g, " ").trim().slice(0, 80) : conversation.title;
    await prisma.conversation.update({
      where: { id: conversationId },
      data: { title, updatedAt: new Date() },
    });

    return {
      userMessage: presentMessage(userMessage),
      assistantMessage: presentMessage(assistantMessage),
    };
  } catch (error) {
    await prisma.message.delete({ where: { id: userMessage.id } });
    throw error;
  }
}

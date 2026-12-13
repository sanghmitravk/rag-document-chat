import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { z } from "zod";
import { env } from "../config/env";
import { asyncHandler } from "../utils/asyncHandler";
import { parseUuid } from "../utils/ids";
import { parseOrThrow } from "../utils/parse";
import * as authService from "../services/auth/authService";
import { clearSessionCookie, setSessionCookie } from "../services/auth/session";
import * as documentService from "../services/documents/documentService";
import * as chatService from "../services/chat/chatService";
import { AppError } from "../utils/errors";
import { prisma } from "../lib/prisma";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_BYTES, files: 1 },
});

export function uploadSingle(field: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    upload.single(field)(req, res, (error: unknown) => {
      if (error) next(error);
      else next();
    });
  };
}

function userId(req: Request) {
  if (!req.userId) throw new AppError(401, "Authentication required.", "UNAUTHORIZED");
  return req.userId;
}

export const register = asyncHandler(async (req, res) => {
  const input = parseOrThrow(authService.authValidators.registerSchema, req.body);
  const user = await authService.register(input);
  setSessionCookie(res, user.id);
  res.status(201).json({ data: user });
});

export const login = asyncHandler(async (req, res) => {
  const input = parseOrThrow(authService.authValidators.loginSchema, req.body);
  const user = await authService.login(input);
  setSessionCookie(res, user.id);
  res.json({ data: user });
});

export const logout = asyncHandler(async (_req, res) => {
  clearSessionCookie(res);
  res.json({ data: { loggedOut: true } });
});

export const me = asyncHandler(async (req, res) => {
  const user = await authService.getCurrentUser(userId(req));
  res.json({ data: user });
});

export const updateMe = asyncHandler(async (req, res) => {
  const input = parseOrThrow(authService.authValidators.profileSchema, req.body);
  const user = await authService.updateProfile(userId(req), input.name);
  res.json({ data: user });
});

export const deleteMe = asyncHandler(async (req, res) => {
  const input = parseOrThrow(z.object({ confirmEmail: z.string().trim().email() }), req.body);
  try {
    await authService.deleteAccount(userId(req), input.confirmEmail);
    clearSessionCookie(res);
    res.json({ data: { deleted: true } });
  } catch (error) {
    if (error instanceof AppError && error.code === "CLEANUP_INCOMPLETE") {
      clearSessionCookie(res);
    }
    throw error;
  }
});

export const health = asyncHandler(async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  const extension = await prisma.$queryRaw<Array<{ extname: string }>>`
    SELECT extname FROM pg_extension WHERE extname = 'vector'
  `;
  if (extension.length === 0) {
    res.status(503).json({ data: { status: "degraded", database: "up", vector: false } });
    return;
  }
  res.json({ data: { status: "ok", database: "up", vector: true } });
});

export const stats = asyncHandler(async (req, res) => {
  res.json({ data: await documentService.dashboardStats(userId(req)) });
});

const statusSchema = z.enum(["UPLOADING", "PROCESSING", "INDEXED", "FAILED"]).optional();

export const uploadDocument = asyncHandler(async (req, res) => {
  if (!req.file) throw new AppError(400, "A file is required.", "VALIDATION_ERROR");
  const document = await documentService.createFromUpload(userId(req), req.file);
  res.status(201).json({ data: document });
});

export const listDocuments = asyncHandler(async (req, res) => {
  const search = typeof req.query.search === "string" ? req.query.search : undefined;
  const status = parseOrThrow(statusSchema, typeof req.query.status === "string" ? req.query.status : undefined);
  res.json({ data: await documentService.listDocuments(userId(req), search, status) });
});

export const getDocument = asyncHandler(async (req, res) => {
  res.json({ data: await documentService.getDocument(userId(req), parseUuid(req.params.id, "Document")) });
});

export const deleteDocument = asyncHandler(async (req, res) => {
  await documentService.deleteDocument(userId(req), parseUuid(req.params.id, "Document"));
  res.json({ data: { deleted: true } });
});

export const uploadVersion = asyncHandler(async (req, res) => {
  if (!req.file) throw new AppError(400, "A file is required.", "VALIDATION_ERROR");
  const document = await documentService.addVersion(userId(req), parseUuid(req.params.id, "Document"), req.file);
  res.status(201).json({ data: document });
});

export const listVersions = asyncHandler(async (req, res) => {
  const documentId = parseUuid(req.params.id, "Document");
  const document = await documentService.getDocument(userId(req), documentId);
  const versions = await documentService.listVersions(userId(req), documentId);
  res.json({
    data: versions.map((version) => ({
      ...version,
      active: document.activeVersion?.id === version.id,
    })),
  });
});

export const previewDocument = asyncHandler(async (req, res) => {
  res.json({ data: await documentService.getPreview(userId(req), parseUuid(req.params.id, "Document")) });
});

export const downloadDocument = asyncHandler(async (req, res) => {
  const file = await documentService.readOriginalFile(userId(req), parseUuid(req.params.id, "Document"));
  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.send(file.data);
});

export const createConversation = asyncHandler(async (req, res) => {
  const input = parseOrThrow(chatService.chatValidators.createConversation, req.body ?? {});
  const conversation = await chatService.createConversation(userId(req), input.title, input.documentIds);
  res.status(201).json({ data: conversation });
});

export const listConversations = asyncHandler(async (req, res) => {
  res.json({ data: await chatService.listConversations(userId(req)) });
});

export const getConversation = asyncHandler(async (req, res) => {
  res.json({
    data: await chatService.getConversation(userId(req), parseUuid(req.params.id, "Conversation")),
  });
});

export const updateConversation = asyncHandler(async (req, res) => {
  const input = parseOrThrow(chatService.chatValidators.updateConversation, req.body ?? {});
  const conversation = await chatService.updateConversation(userId(req), parseUuid(req.params.id, "Conversation"), input);
  res.json({ data: conversation });
});

export const deleteConversation = asyncHandler(async (req, res) => {
  await chatService.deleteConversation(userId(req), parseUuid(req.params.id, "Conversation"));
  res.json({ data: { deleted: true } });
});

export const sendMessage = asyncHandler(async (req, res) => {
  const input = parseOrThrow(chatService.chatValidators.sendMessage, req.body);
  const result = await chatService.sendMessage(
    userId(req),
    parseUuid(req.params.id, "Conversation"),
    input.content,
    input.documentIds,
  );
  res.status(201).json({ data: result });
});

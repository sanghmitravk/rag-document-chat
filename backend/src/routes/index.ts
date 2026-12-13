import { Router } from "express";
import { requireAuth } from "../middleware/auth";
import { authRateLimit, chatRateLimit, uploadRateLimit } from "../middleware/rateLimit";
import {
  createConversation,
  deleteConversation,
  deleteDocument,
  deleteMe,
  downloadDocument,
  getConversation,
  getDocument,
  health,
  listConversations,
  listDocuments,
  listVersions,
  login,
  logout,
  me,
  previewDocument,
  register,
  sendMessage,
  stats,
  updateConversation,
  updateMe,
  uploadDocument,
  uploadSingle,
  uploadVersion,
} from "../controllers/apiController";

export const apiRouter = Router();

apiRouter.get("/health", health);

apiRouter.post("/auth/register", authRateLimit, register);
apiRouter.post("/auth/login", authRateLimit, login);
apiRouter.post("/auth/logout", logout);
apiRouter.get("/auth/me", requireAuth, me);
apiRouter.patch("/auth/me", requireAuth, updateMe);
apiRouter.delete("/auth/account", requireAuth, deleteMe);

apiRouter.get("/dashboard/stats", requireAuth, stats);

apiRouter.post("/documents/upload", requireAuth, uploadRateLimit, uploadSingle("file"), uploadDocument);
apiRouter.get("/documents", requireAuth, listDocuments);
apiRouter.get("/documents/:id", requireAuth, getDocument);
apiRouter.delete("/documents/:id", requireAuth, deleteDocument);
apiRouter.post("/documents/:id/versions", requireAuth, uploadRateLimit, uploadSingle("file"), uploadVersion);
apiRouter.get("/documents/:id/versions", requireAuth, listVersions);
apiRouter.get("/documents/:id/preview", requireAuth, previewDocument);
apiRouter.get("/documents/:id/file", requireAuth, downloadDocument);

apiRouter.post("/chat/conversations", requireAuth, createConversation);
apiRouter.get("/chat/conversations", requireAuth, listConversations);
apiRouter.get("/chat/conversations/:id", requireAuth, getConversation);
apiRouter.patch("/chat/conversations/:id", requireAuth, updateConversation);
apiRouter.delete("/chat/conversations/:id", requireAuth, deleteConversation);
apiRouter.post("/chat/conversations/:id/messages", requireAuth, chatRateLimit, sendMessage);

apiRouter.use((_req, res) => {
  res.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found." } });
});

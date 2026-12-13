export type DocumentStatus = "UPLOADING" | "PROCESSING" | "INDEXED" | "FAILED";

export type User = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
};

export type DocumentVersionSummary = {
  id: string;
  versionNumber: number;
  status: DocumentStatus;
  pageCount?: number | null;
  errorMessage?: string | null;
};

export type DocumentItem = {
  id: string;
  name: string;
  mimeType: string;
  fileSize: number;
  status: DocumentStatus;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  activeVersion: DocumentVersionSummary | null;
  latestVersion: DocumentVersionSummary | null;
};

export type DocumentVersion = {
  id: string;
  versionNumber: number;
  status: DocumentStatus;
  errorMessage: string | null;
  pageCount: number | null;
  fileSize: number;
  mimeType: string;
  createdAt: string;
  active: boolean;
};

export type PreviewChunk = {
  id: string;
  chunkIndex: number;
  content: string;
  pageNumber: number | null;
  sectionHeading: string | null;
  tokenCount: number;
};

export type Citation = {
  id: string;
  chunkId: string | null;
  documentId: string;
  documentVersionId: string;
  documentName: string;
  versionNumber: number;
  pageNumber: number | null;
  excerpt: string;
};

export type ChatMessage = {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  createdAt: string;
  citations: Citation[];
};

export type ConversationSummary = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  documentIds: string[];
  preview: string;
};

export type ConversationDetail = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  documentIds: string[];
  messages: ChatMessage[];
};

export type DashboardStats = {
  documentCount: number;
  indexedCount: number;
  processingCount: number;
  failedCount: number;
  conversationCount: number;
  recentDocuments: DocumentItem[];
  recentConversations: Array<{ id: string; title: string; updatedAt: string }>;
};

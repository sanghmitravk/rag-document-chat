import { env } from "../../config/env";
import {
  HashEmbeddingProvider,
  LexicalChatProvider,
  OpenAIChatProvider,
  OpenAIEmbeddingProvider,
} from "./providers";
import type { ChatProvider, EmbeddingProvider } from "./types";

let embeddingProvider: EmbeddingProvider | null = null;
let chatProvider: ChatProvider | null = null;

export function getEmbeddingProvider() {
  if (!embeddingProvider) {
    embeddingProvider = env.AI_PROVIDER === "test" ? new HashEmbeddingProvider() : new OpenAIEmbeddingProvider();
  }
  return embeddingProvider;
}

export function getChatProvider() {
  if (!chatProvider) {
    chatProvider = env.AI_PROVIDER === "test" ? new LexicalChatProvider() : new OpenAIChatProvider();
  }
  return chatProvider;
}

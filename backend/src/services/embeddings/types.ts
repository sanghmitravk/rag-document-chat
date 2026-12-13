export type ChatTurn = {
  role: "system" | "user";
  content: string;
};

export interface EmbeddingProvider {
  embed(texts: string[]): Promise<number[][]>;
}

export interface ChatProvider {
  complete(messages: ChatTurn[]): Promise<string>;
}

export const aiMetrics = {
  chatCalls: 0,
  embeddingCalls: 0,
};

export function resetAiMetrics() {
  aiMetrics.chatCalls = 0;
  aiMetrics.embeddingCalls = 0;
}

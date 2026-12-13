import { getChatProvider, getEmbeddingProvider } from "../embeddings";
import { retrieveChunks, type RetrievedChunk } from "../retrieval/retrievalService";
import {
  INSUFFICIENT_ANSWER,
  buildGroundingPrompt,
  interpretGroundedResponse,
  type GroundedAnswer,
} from "./prompt";

const EMPTY_ANSWER: GroundedAnswer = {
  answer: INSUFFICIENT_ANSWER,
  citations: [],
  insufficient: true,
};

export async function answerQuestion(input: {
  userId: string;
  question: string;
  documentIds?: string[];
}): Promise<GroundedAnswer & { chunks: RetrievedChunk[] }> {
  const question = input.question.trim();
  if (!/[a-z0-9]/i.test(question)) {
    return { ...EMPTY_ANSWER, chunks: [] };
  }

  if (input.documentIds && input.documentIds.length === 0) {
    return { ...EMPTY_ANSWER, chunks: [] };
  }

  const [queryEmbedding] = await getEmbeddingProvider().embed([question.slice(0, 2000)]);
  const chunks = await retrieveChunks({
    userId: input.userId,
    query: question,
    queryEmbedding,
    documentIds: input.documentIds,
  });

  if (chunks.length === 0) {
    return { ...EMPTY_ANSWER, chunks: [] };
  }

  const prompt = buildGroundingPrompt(question, chunks);
  const raw = await getChatProvider().complete([
    { role: "system", content: prompt.system },
    { role: "user", content: prompt.user },
  ]);
  const grounded = interpretGroundedResponse(raw, chunks);
  return { ...grounded, chunks };
}

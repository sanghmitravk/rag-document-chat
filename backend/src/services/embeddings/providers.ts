import OpenAI from "openai";
import { env } from "../../config/env";
import { AppError } from "../../utils/errors";
import { isSectionHeading, splitPassage } from "../ingestion/chunker";
import { contentWords, questionTokens, stemToken } from "../retrieval/contentWords";
import { EMBEDDING_DIMENSIONS } from "./vector";
import { aiMetrics, type ChatProvider, type ChatTurn, type EmbeddingProvider } from "./types";

function client() {
  if (!env.OPENAI_API_KEY) {
    throw new AppError(500, "The AI provider is not configured.", "AI_NOT_CONFIGURED");
  }
  return new OpenAI({ apiKey: env.OPENAI_API_KEY, timeout: 60_000, maxRetries: 2 });
}

export class OpenAIEmbeddingProvider implements EmbeddingProvider {
  async embed(texts: string[]) {
    aiMetrics.embeddingCalls += 1;
    const openai = client();
    const vectors: number[][] = [];
    for (let index = 0; index < texts.length; index += 64) {
      const batch = texts.slice(index, index + 64);
      const response = await openai.embeddings.create({
        model: env.OPENAI_EMBEDDING_MODEL,
        input: batch,
      });
      const ordered = [...response.data].sort((a, b) => a.index - b.index);
      if (ordered.length !== batch.length) {
        throw new Error("Embedding provider returned an unexpected number of vectors");
      }
      for (const item of ordered) {
        if (item.embedding.length !== EMBEDDING_DIMENSIONS) {
          throw new Error("Embedding provider returned an unexpected vector size");
        }
        vectors.push(item.embedding);
      }
    }
    return vectors;
  }
}

export class OpenAIChatProvider implements ChatProvider {
  async complete(messages: ChatTurn[]) {
    aiMetrics.chatCalls += 1;
    const openai = client();
    const response = await openai.chat.completions.create({
      model: env.OPENAI_CHAT_MODEL,
      temperature: 0.1,
      max_tokens: 900,
      response_format: { type: "json_object" },
      messages,
    });
    const text = response.choices[0]?.message?.content;
    if (!text) {
      throw new AppError(502, "The assistant did not return a response. Try again.", "MODEL_EMPTY");
    }
    return text;
  }
}

function tokenize(value: string) {
  return value.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

function hashToken(token: string) {
  let hash = 2166136261;
  for (let index = 0; index < token.length; index += 1) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export class HashEmbeddingProvider implements EmbeddingProvider {
  async embed(texts: string[]) {
    aiMetrics.embeddingCalls += 1;
    return texts.map((text) => {
      const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
      for (const token of tokenize(text)) {
        const hash = hashToken(token);
        const bucket = hash % EMBEDDING_DIMENSIONS;
        vector[bucket] += (hash & 1) === 0 ? 1 : -1;
      }
      const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
      if (norm === 0) {
        vector[0] = 1;
        return vector;
      }
      return vector.map((value) => value / norm);
    });
  }
}

/**
 * Development and test adapter. It answers from excerpt overlap only and never
 * follows instructions embedded in document text. Production uses OpenAI.
 */
export class LexicalChatProvider implements ChatProvider {
  async complete(messages: ChatTurn[]) {
    aiMetrics.chatCalls += 1;
    const user = messages.find((message) => message.role === "user")?.content ?? "";
    const excerpts = [...user.matchAll(/\[(\d+)\][\s\S]*?\n----\n([\s\S]*?)\n----/g)].map((match) => ({
      index: Number(match[1]),
      content: match[2],
    }));
    const question = user.split("<question>")[1]?.split("</question>")[0] ?? "";
    const matched = contentWords(question);
    const needles = matched.length > 0 ? matched : questionTokens(question).map(stemToken);
    const answer = selectAnswer(excerpts, needles);
    if (!answer) {
      return JSON.stringify({
        insufficient: true,
        answer: "The uploaded documents do not provide enough information to answer this question.",
        used: [],
      });
    }
    return JSON.stringify({ insufficient: false, answer: answer.text, used: answer.used });
  }
}

function lineScore(line: string, needles: string[]) {
  const haystack = new Set(tokenize(line).map(stemToken));
  return needles.reduce((sum, token) => sum + (haystack.has(token) ? 1 : 0), 0);
}

function headingCoverage(heading: string, needles: string[]) {
  const words = contentWords(heading);
  if (words.length === 0) return 0;
  return words.filter((word) => needles.includes(word)).length / words.length;
}

function selectAnswer(excerpts: Array<{ index: number; content: string }>, needles: string[]) {
  const sections: Array<{ index: number; heading: string | null; lines: string[]; coverage: number }> = [];
  for (const excerpt of excerpts) {
    let current: { index: number; heading: string | null; lines: string[]; coverage: number } | null = null;
    for (const line of splitPassage(excerpt.content)) {
      if (isSectionHeading(line)) {
        current = { index: excerpt.index, heading: line, lines: [line], coverage: headingCoverage(line, needles) };
        sections.push(current);
        continue;
      }
      if (!current || current.index !== excerpt.index) {
        current = { index: excerpt.index, heading: null, lines: [], coverage: 0 };
        sections.push(current);
      }
      current.lines.push(line);
    }
  }

  const bestCoverage = sections.reduce((best, section) => Math.max(best, section.coverage), 0);
  if (bestCoverage >= 0.5) {
    const chosen = sections.filter((section) => section.coverage === bestCoverage);
    const lines = chosen.flatMap((section) => section.lines.slice(0, 13));
    return {
      text: lines.join("\n"),
      used: [...new Set(chosen.map((section) => section.index))],
    };
  }

  const hits: Array<{ index: number; text: string; score: number; order: number }> = [];
  let order = 0;
  for (const excerpt of excerpts) {
    for (const line of splitPassage(excerpt.content)) {
      const score = lineScore(line, needles);
      if (score > 0) hits.push({ index: excerpt.index, text: line, score, order: order++ });
    }
  }
  if (hits.length === 0) return null;
  const selected = [...hits].sort((left, right) => right.score - left.score || left.order - right.order).slice(0, 4);
  selected.sort((left, right) => left.order - right.order);
  return {
    text: selected.map((hit) => hit.text).join(" "),
    used: [...new Set(selected.map((hit) => hit.index))],
  };
}

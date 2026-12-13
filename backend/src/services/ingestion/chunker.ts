import { getEncoding } from "js-tiktoken";

let encoder: ReturnType<typeof getEncoding> | null = null;

export function countTokens(text: string) {
  if (!text) return 0;
  try {
    encoder ??= getEncoding("cl100k_base");
    return encoder.encode(text).length;
  } catch {
    return Math.ceil(text.length / 4);
  }
}

export type TextPart = {
  text: string;
  pageNumber: number | null;
  heading: string | null;
};

export type DraftChunk = {
  content: string;
  tokenCount: number;
  pageNumber: number | null;
  sectionHeading: string | null;
};

type Sentence = {
  text: string;
  tokens: number;
  pageNumber: number | null;
  heading: string | null;
};

const TARGET_TOKENS = 900;
const MAX_TOKENS = 1000;
const OVERLAP_TOKENS = 130;

function splitSentences(text: string) {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  return cleaned
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function splitOversized(sentence: Sentence): Sentence[] {
  if (sentence.tokens <= MAX_TOKENS) return [sentence];
  const words = sentence.text.split(/\s+/);
  const pieces: Sentence[] = [];
  let current: string[] = [];
  let tokens = 0;

  const push = () => {
    if (current.length === 0) return;
    const text = current.join(" ");
    pieces.push({ ...sentence, text, tokens: countTokens(text) });
    current = [];
    tokens = 0;
  };

  for (const word of words) {
    const wordTokens = Math.max(1, countTokens(word));
    if (tokens + wordTokens > 800 && current.length > 0) push();
    current.push(word);
    tokens += wordTokens;
  }
  push();
  return pieces;
}

function dominantPage(sentences: Sentence[]) {
  const scores = new Map<number, number>();
  for (const sentence of sentences) {
    if (sentence.pageNumber == null) continue;
    scores.set(sentence.pageNumber, (scores.get(sentence.pageNumber) ?? 0) + sentence.tokens);
  }
  let best: number | null = null;
  let bestScore = -1;
  for (const [page, score] of scores) {
    if (score > bestScore) {
      best = page;
      bestScore = score;
    }
  }
  return best;
}

function currentHeading(sentences: Sentence[]) {
  let heading: string | null = null;
  for (const sentence of sentences) {
    if (sentence.heading) heading = sentence.heading;
  }
  return heading;
}

function overlap(sentences: Sentence[]) {
  const kept: Sentence[] = [];
  let tokens = 0;
  for (let index = sentences.length - 1; index >= 0; index -= 1) {
    const sentence = sentences[index];
    if (kept.length > 0 && tokens >= OVERLAP_TOKENS) break;
    kept.unshift(sentence);
    tokens += sentence.tokens;
  }
  if (kept.length === sentences.length && kept.length > 1) kept.shift();
  return kept;
}

function toChunk(sentences: Sentence[]): DraftChunk | null {
  const content = sentences
    .map((sentence) => sentence.text)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (!content) return null;
  return {
    content,
    tokenCount: countTokens(content),
    pageNumber: dominantPage(sentences),
    sectionHeading: currentHeading(sentences),
  };
}

export function chunkParts(parts: TextPart[]): DraftChunk[] {
  const sentences = parts
    .flatMap((part) =>
      splitSentences(part.text).flatMap((text) =>
        splitOversized({
          text,
          tokens: countTokens(text),
          pageNumber: part.pageNumber,
          heading: part.heading,
        }),
      ),
    )
    .filter((sentence) => sentence.text.trim().length > 0);

  const chunks: DraftChunk[] = [];
  let buffer: Sentence[] = [];
  let tokens = 0;
  let hasNew = false;

  const emit = (keepOverlap: boolean) => {
    if (!hasNew) return;
    const chunk = toChunk(buffer);
    const previous = chunks[chunks.length - 1];
    if (chunk && (!previous || previous.content !== chunk.content)) {
      if (chunk.tokenCount < 40 && previous && previous.tokenCount + chunk.tokenCount <= MAX_TOKENS) {
        previous.content = `${previous.content} ${chunk.content}`.trim();
        previous.tokenCount = countTokens(previous.content);
        previous.pageNumber = previous.pageNumber ?? chunk.pageNumber;
        previous.sectionHeading = previous.sectionHeading ?? chunk.sectionHeading;
      } else {
        chunks.push(chunk);
      }
    }
    if (keepOverlap) {
      buffer = overlap(buffer);
      tokens = buffer.reduce((sum, sentence) => sum + sentence.tokens, 0);
      hasNew = false;
      return;
    }
    buffer = [];
    tokens = 0;
    hasNew = false;
  };

  for (const sentence of sentences) {
    if (tokens > 0 && tokens + sentence.tokens > TARGET_TOKENS && tokens >= 500) {
      emit(true);
    }
    buffer.push(sentence);
    tokens += sentence.tokens;
    hasNew = true;
    if (tokens >= MAX_TOKENS) emit(true);
  }

  emit(false);
  return chunks;
}

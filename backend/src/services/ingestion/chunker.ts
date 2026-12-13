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

export function isSectionHeading(line: string) {
  const text = line.trim();
  if (text.length < 3 || text.length > 40) return false;
  if (!/^[A-Z]/.test(text)) return false;
  if (text.includes(":")) return false;
  if (/[.!?]["”]?$/.test(text)) return false;
  if (/[@|]|[0-9]/.test(text)) return false;
  const words = text.split(/\s+/);
  return words.length >= 1 && words.length <= 6;
}

function rejoinWrappedLines(text: string) {
  const raw = text
    .split(/\n+/)
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean);
  const joined: string[] = [];
  for (const line of raw) {
    const previous = joined[joined.length - 1];
    if (previous && previous.endsWith("-") && /^[a-z]/.test(line)) {
      joined[joined.length - 1] = `${previous.slice(0, -1)}${line}`;
      continue;
    }
    if (previous && !/[.!?:"”]$/.test(previous) && /^[a-z(“"]/.test(line)) {
      joined[joined.length - 1] = `${previous} ${line}`;
      continue;
    }
    joined.push(line);
  }
  return joined;
}

export function splitPassage(text: string) {
  const units: string[] = [];
  for (const rawLine of rejoinWrappedLines(text)) {
    for (const bulletPart of rawLine.split(/[●•]\s*/)) {
      const line = bulletPart.replace(/[ \t]+/g, " ").trim().replace(/^[-–—]\s+/, "");
      if (!line) continue;
      const sentences = line
        .split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/)
        .map((part) => part.trim())
        .filter(Boolean);
      units.push(...sentences);
    }
  }
  return units;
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
    .join("\n")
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
    .flatMap((part) => {
      let section = part.heading;
      return splitPassage(part.text).flatMap((text) => {
        if (isSectionHeading(text)) section = text;
        return splitOversized({
          text,
          tokens: countTokens(text),
          pageNumber: part.pageNumber,
          heading: section,
        });
      });
    })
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
      const sameHeading = (previous?.sectionHeading ?? null) === (chunk.sectionHeading ?? null);
      if (
        chunk.tokenCount < 40 &&
        previous &&
        sameHeading &&
        previous.tokenCount + chunk.tokenCount <= MAX_TOKENS
      ) {
        previous.content = `${previous.content}\n${chunk.content}`.trim();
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
    const bufferHeading = buffer[buffer.length - 1]?.heading ?? null;
    if (buffer.length > 0 && sentence.heading !== bufferHeading) emit(false);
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

const QUESTION_WORDS = new Set([
  "a",
  "an",
  "the",
  "what",
  "which",
  "who",
  "is",
  "are",
  "was",
  "were",
  "of",
  "in",
  "on",
  "for",
  "to",
  "and",
  "or",
  "this",
  "that",
  "these",
  "those",
  "document",
  "documents",
  "please",
  "how",
  "does",
  "do",
  "me",
  "my",
  "with",
  "from",
  "about",
  "tell",
  "describe",
  "explain",
  "i",
  "should",
  "all",
  "be",
  "there",
]);

export function questionTokens(question: string) {
  return question.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

export function stemToken(word: string) {
  if (word.length > 4 && word.endsWith("ed")) {
    let base = word.slice(0, -2);
    if (base.length > 2 && base[base.length - 1] === base[base.length - 2]) base = base.slice(0, -1);
    return base;
  }
  return word;
}

export function contentWords(question: string) {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const token of questionTokens(question)) {
    if (QUESTION_WORDS.has(token)) continue;
    const stemmed = stemToken(token);
    if (seen.has(stemmed)) continue;
    seen.add(stemmed);
    words.push(stemmed);
  }
  return words;
}

export function keywordSearchQuery(question: string): { mode: "or" | "plain"; text: string } {
  const words = contentWords(question);
  if (words.length === 0) return { mode: "plain", text: question };
  return { mode: "or", text: words.join(" or ") };
}

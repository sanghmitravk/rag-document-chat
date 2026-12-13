export type TextPart = {
  text: string;
  pageNumber: number | null;
  heading: string | null;
};

export type ExtractionResult = {
  parts: TextPart[];
  pageCount: number | null;
  metadata: Record<string, string | number | boolean | null>;
};

export function normalizeText(input: string) {
  return input
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function decodeBasicEntities(value: string) {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export function stripTags(value: string) {
  return decodeBasicEntities(value.replace(/<[^>]+>/g, " "));
}

export function htmlToStructuredText(html: string) {
  let text = html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "");
  text = text.replace(/<table[\s\S]*?<\/table>/gi, (table) => {
    const rows = [...table.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((row) => {
      const cells = [...row[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) =>
        stripTags(cell[1]).replace(/\s+/g, " ").trim(),
      );
      return cells.filter(Boolean).join(" | ");
    });
    return `\n${rows.filter(Boolean).join("\n")}\n`;
  });
  text = text.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_match, level: string, body: string) => {
    return `\n${"#".repeat(Number(level))} ${stripTags(body).replace(/\s+/g, " ").trim()}\n`;
  });
  text = text.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n").replace(/<\/li>/gi, "\n");
  return normalizeText(stripTags(text).replace(/[ ]{2,}/g, " "));
}

export function markdownParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let heading: string | null = null;
  let buffer: string[] = [];

  const flush = () => {
    const value = normalizeText(buffer.join("\n"));
    if (value) parts.push({ text: value, pageNumber: null, heading });
    buffer = [];
  };

  for (const line of text.split("\n")) {
    const match = /^(#{1,6})\s+(.+)$/.exec(line.trim());
    if (match) {
      flush();
      heading = match[2].trim();
      continue;
    }
    buffer.push(line);
  }
  flush();
  return parts;
}

export function plainTextParts(text: string, pageNumber: number | null = null): TextPart[] {
  const normalized = normalizeText(text);
  if (!normalized) return [];
  const lines = normalized.split("\n").map((line) => line.trim()).filter(Boolean);
  const first = lines[0] ?? "";
  const heading = first.length > 0 && first.length <= 80 && !/[.!?]$/.test(first) ? first : null;
  return [{ text: normalized, pageNumber, heading }];
}

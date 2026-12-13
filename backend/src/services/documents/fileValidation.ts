import { AppError } from "../../utils/errors";

export type DetectedFile = {
  kind: "pdf" | "docx" | "txt" | "md";
  mime: string;
  extension: ".pdf" | ".docx" | ".txt" | ".md";
};

const DOCX_MARKER = Buffer.from("word/document.xml");

export function isPdf(buffer: Buffer) {
  return buffer.length >= 5 && buffer.subarray(0, 5).toString("utf8") === "%PDF-";
}

export function isDocx(buffer: Buffer) {
  const zip = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  return zip && buffer.includes(DOCX_MARKER);
}

export function isUtf8Text(buffer: Buffer) {
  if (buffer.length === 0 || buffer.includes(0) || isPdf(buffer)) return false;
  if (buffer[0] === 0x50 && buffer[1] === 0x4b) return false;
  const text = buffer.toString("utf8");
  const replacementCount = text.split("\uFFFD").length - 1;
  return replacementCount / text.length < 0.02;
}

export function extensionOf(filename: string) {
  const base = filename.split(/[/\\]/).pop() ?? "";
  const match = base.toLowerCase().match(/(\.[a-z0-9]+)$/);
  return match?.[1] ?? "";
}

export function safeDisplayName(filename: string) {
  const base = filename.split(/[/\\]/).pop()?.replace(/\0/g, "") ?? "document";
  const cleaned = base.replace(/[^\w.\- ()[\]]+/g, "_").slice(0, 180).trim();
  return cleaned || "document";
}

export function asciiDownloadName(filename: string) {
  const cleaned = safeDisplayName(filename).replace(/["\r\n]/g, "_");
  return cleaned || "document";
}

export function detectFile(buffer: Buffer, filename: string): DetectedFile {
  if (buffer.length === 0) {
    throw new AppError(400, "The file is empty.", "INVALID_FILE");
  }

  const extension = extensionOf(filename);
  if (extension === ".pdf") {
    if (!isPdf(buffer)) {
      throw new AppError(400, "File content is not a valid PDF.", "INVALID_FILE");
    }
    return { kind: "pdf", mime: "application/pdf", extension: ".pdf" };
  }

  if (extension === ".docx") {
    if (!isDocx(buffer)) {
      throw new AppError(400, "File content is not a valid DOCX document.", "INVALID_FILE");
    }
    return {
      kind: "docx",
      mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      extension: ".docx",
    };
  }

  if (extension === ".txt" || extension === ".md" || extension === ".markdown") {
    if (!isUtf8Text(buffer)) {
      throw new AppError(400, "File content is not valid UTF-8 text.", "INVALID_FILE");
    }
    if (extension === ".txt") {
      return { kind: "txt", mime: "text/plain", extension: ".txt" };
    }
    return { kind: "md", mime: "text/markdown", extension: ".md" };
  }

  throw new AppError(
    400,
    "Unsupported file type. Upload a PDF, DOCX, TXT, or Markdown file.",
    "INVALID_FILE",
  );
}

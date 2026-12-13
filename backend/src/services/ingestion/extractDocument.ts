import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { AppError } from "../../utils/errors";
import type { DetectedFile } from "../documents/fileValidation";
import {
  htmlToStructuredText,
  markdownParts,
  normalizeText,
  plainTextParts,
  type ExtractionResult,
} from "./text";

/**
 * Extractors share one result shape so a future OCR implementation for scanned
 * PDFs can be added without changing chunking, embeddings, or retrieval.
 */
export async function extractDocument(file: DetectedFile, buffer: Buffer): Promise<ExtractionResult> {
  if (file.kind === "pdf") return extractPdf(buffer);
  if (file.kind === "docx") return extractDocx(buffer);
  const text = normalizeText(buffer.toString("utf8"));
  if (!text) {
    throw new AppError(422, "No extractable text was found in this file.", "NO_TEXT");
  }
  return {
    parts: file.kind === "md" ? markdownParts(text) : plainTextParts(text),
    pageCount: null,
    metadata: { sourceType: file.kind, ocr: false },
  };
}

async function extractPdf(buffer: Buffer): Promise<ExtractionResult> {
  try {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const extracted = await extractText(pdf, { mergePages: false });
    const pages = Array.isArray(extracted.text) ? extracted.text : [String(extracted.text ?? "")];
    const parts = pages.flatMap((page, index) => plainTextParts(String(page), index + 1));
    if (parts.length === 0) {
      throw new AppError(
        422,
        "This PDF has no text layer. OCR for scanned documents is not enabled.",
        "OCR_UNAVAILABLE",
      );
    }
    return {
      parts,
      pageCount: pages.length,
      metadata: { sourceType: "pdf", ocr: false, pageCount: pages.length },
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(422, "The PDF could not be read. It may be corrupt or scanned.", "EXTRACT_FAILED");
  }
}

async function extractDocx(buffer: Buffer): Promise<ExtractionResult> {
  try {
    const html = await mammoth.convertToHtml({ buffer });
    const text = htmlToStructuredText(html.value);
    const parts = markdownParts(text);
    if (parts.length === 0) {
      throw new AppError(422, "No extractable text was found in this document.", "NO_TEXT");
    }
    return {
      parts,
      pageCount: null,
      metadata: { sourceType: "docx", ocr: false, pageNumbersAvailable: false },
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(422, "The DOCX file could not be read.", "EXTRACT_FAILED");
  }
}

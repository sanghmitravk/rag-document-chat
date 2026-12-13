import { describe, expect, it } from "vitest";
import { LexicalChatProvider } from "../src/services/embeddings/providers";
import { buildGroundingPrompt } from "../src/services/rag/prompt";
import type { RetrievedChunk } from "../src/services/retrieval/retrievalService";
import { keywordSearchQuery } from "../src/services/retrieval/contentWords";

function chunk(id: string, content: string): RetrievedChunk {
  return {
    id,
    content,
    pageNumber: 1,
    chunkIndex: 0,
    documentId: "22222222-2222-4222-8222-222222222222",
    documentVersionId: "33333333-3333-4333-8333-333333333333",
    documentName: "Resume.pdf",
    versionNumber: 1,
    sectionHeading: null,
    similarity: 0.4,
    keywordRank: 0.2,
  };
}

const excerpts = [
  chunk("11111111-1111-4111-8111-111111111111", "Ada Lovelace ada@example.com | 5550100 | London"),
  chunk(
    "11111111-1111-4111-8111-111111111112",
    "Senior engineer building security-focused platforms with TypeScript.",
  ),
  chunk(
    "11111111-1111-4111-8111-111111111113",
    "Designed authentication and authorization and led security-focused code reviews.",
  ),
  chunk(
    "11111111-1111-4111-8111-111111111114",
    "Remediated an HTML injection vulnerability and improved the security posture.",
  ),
];

describe("keyword query", () => {
  it("does not require question words such as tell", () => {
    const query = keywordSearchQuery("tell me about the security");
    expect(query.mode).toBe("or");
    expect(query.text).toBe("security");
    expect(query.text).not.toContain("tell");
  });

  it("treats a what-is question as the same content word", () => {
    expect(keywordSearchQuery("what is security ?")).toEqual({ mode: "or", text: "security" });
  });

  it("stems submitted and drops words that appear all over the brief", () => {
    const query = keywordSearchQuery("what should I submit?");
    expect(query.text).toBe("submit");
    expect(keywordSearchQuery("what all are the things that needs to be submitted").text).toContain("submit");
    expect(keywordSearchQuery("what all are the things that needs to be submitted").text).not.toContain("all");
    expect(keywordSearchQuery("what all are the things that needs to be submitted").text).not.toContain("should");
  });
});

describe("lexical answers", () => {
  const provider = new LexicalChatProvider();

  it.each(["tell me about the security", "what is security ?"])(
    "answers %s from the security lines and skips the contact line",
    async (question) => {
      const prompt = buildGroundingPrompt(question, excerpts);
      const raw = await provider.complete([
        { role: "system", content: prompt.system },
        { role: "user", content: prompt.user },
      ]);
      const parsed = JSON.parse(raw) as { insufficient: boolean; answer: string; used: number[] };
      expect(parsed.insufficient).toBe(false);
      expect(parsed.answer).toContain("security-focused platforms");
      expect(parsed.answer).toContain("authentication and authorization");
      expect(parsed.answer).toContain("security posture");
      expect(parsed.answer).not.toContain("5550100");
      expect(parsed.answer).not.toContain("ada@example.com");
      expect(parsed.used).toEqual([2, 3, 4]);
    },
  );

  it.each([
    "what should I submit?",
    "what is there in what to submit?",
    "what all are the things that needs to be submitted n Virallense assignment?",
  ])("answers %s with the submit bullets", async (question) => {
    const brief = chunk(
      "11111111-1111-4111-8111-111111111121",
      [
        "I make real decisions based on these answers. A wrong answer is worse than no",
        "answer, and I need to see where each answer came from.",
        "When I delete something, I expect it to be gone.",
        "What to submit",
        "Your repo, with its commit history.",
        "A way for us to run it: a deployed URL, or one command that starts everything.",
        "README: how to run it, how it works, and the trade-offs you made.",
        "Your AI setup: the prompts you used, plus one place the AI was wrong.",
        "A demo video: a short demo, then the one decision you would defend hardest.",
      ].join("\n"),
    );
    const prompt = buildGroundingPrompt(question, [brief]);
    const raw = await provider.complete([
      { role: "system", content: prompt.system },
      { role: "user", content: prompt.user },
    ]);
    const parsed = JSON.parse(raw) as { insufficient: boolean; answer: string; used: number[] };
    expect(parsed.insufficient).toBe(false);
    expect(parsed.answer).toContain("What to submit");
    expect(parsed.answer).toContain("Your repo, with its commit history.");
    expect(parsed.answer).toContain("demo video");
    expect(parsed.answer).not.toContain("I make real decisions");
    expect(parsed.answer).not.toContain("expect it to be gone");
    expect(parsed.used).toEqual([1]);
  });
});

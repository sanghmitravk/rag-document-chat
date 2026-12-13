import { describe, expect, it } from "vitest";
import { chunkParts } from "../src/services/ingestion/chunker";
import { countTokens } from "../src/services/ingestion/chunker";

describe("chunking", () => {
  it("keeps chunks near the token budget and overlaps the previous chunk", () => {
    const sentence = "The supplier must deliver written notice before changing the payment schedule. ";
    const parts = [
      {
        text: sentence.repeat(80),
        pageNumber: 3,
        heading: "Payment terms",
      },
    ];
    const chunks = chunkParts(parts);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.tokenCount).toBeLessThanOrEqual(1000);
      expect(chunk.tokenCount).toBe(countTokens(chunk.content));
      expect(chunk.pageNumber).toBe(3);
      expect(chunk.sectionHeading).toBe("Payment terms");
    }
    const previousTail = chunks[0].content.split(" ").slice(-8).join(" ");
    expect(chunks[1].content.includes(previousTail)).toBe(true);
  });

  it("keeps a resume header off the summary and leaves each bullet separate", () => {
    const chunks = chunkParts([
      {
        text: [
          "Ada Lovelace ada@example.com | 5550100 | London",
          "Summary",
          "Senior engineer building security-focused platforms with TypeScript.",
          "● Designed authentication and authorization with JWT and MFA.",
          "● Remediated an HTML injection vulnerability and improved the security posture.",
        ].join("\n"),
        pageNumber: 1,
        heading: "Ada Lovelace",
      },
    ]);
    const lines = chunks.flatMap((chunk) => chunk.content.split("\n"));
    const summary = lines.find((line) => line.includes("security-focused"));
    expect(summary).toBe("Senior engineer building security-focused platforms with TypeScript.");
    expect(summary).not.toContain("5550100");
    expect(lines.some((line) => line.includes("authentication and authorization"))).toBe(true);
    expect(lines.some((line) => line.includes("security posture"))).toBe(true);
    expect(lines.some((line) => line.includes("5550100") && line.includes("security-focused"))).toBe(false);
  });

  it("rejoins a wrapped sentence and keeps a heading with its bullets", () => {
    const chunks = chunkParts([
      {
        text: [
          "I make real decisions based on these answers. A wrong answer is worse than no",
          "answer, and I need to see where each answer came from.",
          "What to submit",
          "Your repo, with its commit history.",
          "A demo video: a short demo, then the one decision you would defend hardest.",
        ].join("\n"),
        pageNumber: 2,
        heading: null,
      },
    ]);
    const submit = chunks.find((chunk) => chunk.sectionHeading === "What to submit");
    expect(submit?.content).toContain("What to submit");
    expect(submit?.content).toContain("Your repo, with its commit history.");
    expect(submit?.content).toContain("demo video");
    expect(submit?.content).not.toContain("wrong answer");
    const quote = chunks.flatMap((chunk) => chunk.content.split("\n")).find((line) => line.includes("worse than no"));
    expect(quote).toContain("answer, and I need to see where each answer came from.");
  });
});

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
});

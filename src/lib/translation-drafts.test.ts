import { describe, expect, it } from "vitest";
import {
  draftText,
  findDraft,
  indexDrafts,
  orderedChunks,
  type TranslationDraftBlock,
  validateDraftBlock,
} from "./translation-drafts";

const block: TranslationDraftBlock = {
  chunks: [
    {
      cn: "设计文件",
      cnLiteral: "一个 设计 文件",
      en: "a design file",
      enLiteral: "design file",
      enOrder: 1,
    },
    {
      cn: "再怎么高保真，",
      cnAlternates: ["保真度再高，"],
      cnLiteral: "无论 多 高 它的 保真度，",
      en: "However high its fidelity,",
      enAlternates: ["No matter how high-fidelity,"],
      enLiteral: "again how high-fidelity,",
      enOrder: 0,
    },
    {
      cn: "也只是一个模拟器。",
      cnLiteral: "是 仍然 一个 模拟器。",
      en: "is still a simulator.",
      enLiteral: "also only is one simulator.",
      enOrder: 2,
    },
  ],
};

describe("translation drafts", () => {
  it("assembles each language in its own word order", () => {
    expect(draftText(block, "cn")).toBe(
      "设计文件再怎么高保真，也只是一个模拟器。"
    );
    expect(draftText(block, "en")).toBe(
      "However high its fidelity, a design file is still a simulator."
    );
    expect(orderedChunks(block, "en").map((chunk) => chunk.enOrder)).toEqual([
      0, 1, 2,
    ]);
  });

  it("accepts a well-formed block", () => {
    expect(validateDraftBlock(block)).toEqual([]);
  });

  it("rejects broken orders and drafts in the wrong language", () => {
    const broken: TranslationDraftBlock = {
      chunks: block.chunks.map((chunk, index) =>
        index === 0
          ? { ...chunk, cnLiteral: "a design file", enOrder: 2 }
          : chunk
      ),
    };
    expect(validateDraftBlock(broken)).toEqual([
      "enOrder must number the chunks 0..n-1, each once",
      "chunk 0: cnLiteral must be Chinese",
    ]);
  });

  it("finds a draft by its text pair, whatever the spacing, in both directions", () => {
    const index = indexDrafts({ blocks: [block] });
    const en =
      "However high its fidelity,\n a design file is still a simulator.";
    const cn = "设计文件再怎么高保真， 也只是一个模拟器。";
    expect(findDraft(index, "en", en, cn)).toBe(block);
    expect(findDraft(index, "cn", cn, en)).toBe(block);
  });

  it("never matches a draft whose article text has changed", () => {
    const index = indexDrafts({ blocks: [block] });
    expect(
      findDraft(
        index,
        "en",
        "A design file is a simulator.",
        draftText(block, "cn")
      )
    ).toBeUndefined();
  });
});

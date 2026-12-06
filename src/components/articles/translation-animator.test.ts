import { describe, expect, it } from "vitest";
import type { TranslationDraftBlock } from "@/lib/translation-drafts";
import {
  DRAFT_OPACITY,
  TranslationAnimator,
  travelKeyframes,
} from "./translation-animator";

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
      cnLiteral: "无论 多 高 它的 保真度，",
      en: "However high its fidelity,",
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

/** The same sentence, chunked where both languages share an order. */
const inOrder: TranslationDraftBlock = {
  chunks: block.chunks.map((chunk, index) => ({ ...chunk, enOrder: index })),
};

function chunkTexts(visual: HTMLElement) {
  return Array.from(
    visual.querySelectorAll<HTMLElement>(".translation-chunk"),
    (chunk) => chunk.textContent
  );
}

function play(animator: TranslationAnimator, until: number) {
  for (let elapsed = 0; elapsed <= until; elapsed += 16) {
    animator.tick(elapsed);
  }
}

describe("TranslationAnimator", () => {
  it("starts from the source, in the source's order and language", () => {
    const visual = document.createElement("span");
    const animator = new TranslationAnimator(visual, block, "en", "cn", 1);
    animator.tick(0);
    expect(visual.textContent).toBe(
      "However high its fidelity, a design file is still a simulator."
    );
    expect(visual.querySelector<HTMLElement>(".translation-chunk")?.lang).toBe(
      "en"
    );
    play(animator, 700);
    expect(visual.querySelector<HTMLElement>(".translation-chunk")?.lang).toBe(
      "zh-CN"
    );
  });

  it("keeps literal drafts that fit within the final text's width", () => {
    const visual = document.createElement("span");
    const animator = new TranslationAnimator(
      visual,
      {
        chunks: block.chunks.map((chunk) => ({
          ...chunk,
          cnLiteral: chunk.cn.replace("也只是", "仅是"),
        })),
      },
      "en",
      "cn",
      1
    );
    play(animator, 700);
    expect(chunkTexts(visual)).toContain("仅是一个模拟器。");
  });

  it("drafts word for word, pale and set solid, before it settles", () => {
    const visual = document.createElement("span");
    const animator = new TranslationAnimator(visual, block, "en", "cn", 1);
    play(animator, 700);
    // The two literal drafts that ran wider than the final text give way to
    // its wording, so the drafts never need a line the paragraph lacks.
    expect(chunkTexts(visual)).toEqual([
      "再怎么高保真，",
      "设计文件",
      "是仍然一个模拟器。",
    ]);
    for (const chunk of visual.querySelectorAll<HTMLElement>(
      ".translation-chunk"
    )) {
      expect(chunk.dataset.phase).toBe("literal");
      expect(Number(chunk.style.opacity)).toBe(DRAFT_OPACITY);
    }
  });

  it("glides the final wording into the target's order word by word", () => {
    const visual = document.createElement("span");
    const animator = new TranslationAnimator(visual, block, "en", "cn", 1);
    play(animator, 1150);
    expect(chunkTexts(visual)).toEqual([
      "设计文件",
      "再怎么高保真，",
      "也只是一个模拟器。",
    ]);
    expect(visual.querySelector("[data-phase='settle']")).not.toBeNull();
    expect(
      visual.querySelectorAll(".translation-token").length
    ).toBeGreaterThan(3);
    // The ink darkens with the motion and is full when it stops.
    const midway = Number(
      visual.querySelector<HTMLElement>(".translation-chunk")?.style.opacity
    );
    expect(midway).toBeGreaterThan(DRAFT_OPACITY);
    expect(midway).toBeLessThan(1);
    expect(animator.tick(animator.duration)).toBe(false);
    expect(visual.textContent).toBe("设计文件再怎么高保真，也只是一个模拟器。");
    expect(visual.querySelector(".translation-chunk[style]")).toBeNull();
  });

  it("only darkens when both languages share an order", () => {
    const visual = document.createElement("span");
    const animator = new TranslationAnimator(visual, inOrder, "en", "cn", 1);
    const moving = new TranslationAnimator(
      document.createElement("span"),
      block,
      "en",
      "cn",
      1
    );
    expect(animator.duration).toBeLessThan(moving.duration);
    for (let elapsed = 0; elapsed <= animator.duration; elapsed += 16) {
      animator.tick(elapsed);
      expect(visual.querySelector(".translation-token")).toBeNull();
    }
    expect(visual.textContent).toBe("设计文件再怎么高保真，也只是一个模拟器。");
  });

  it("leaves out candidates far longer than the final wording", () => {
    const visual = document.createElement("span");
    const [first, ...rest] = block.chunks;
    if (!first) {
      throw new Error("missing chunk");
    }
    const animator = new TranslationAnimator(
      visual,
      {
        chunks: [
          {
            ...first,
            cnAlternates: ["一个用来做设计的、非常非常长的文件"],
          },
          ...rest,
        ],
      },
      "en",
      "cn",
      1
    );
    const seen = new Set<string>();
    for (let elapsed = 0; elapsed <= animator.duration; elapsed += 16) {
      animator.tick(elapsed);
      for (const text of chunkTexts(visual)) {
        seen.add(text ?? "");
      }
    }
    expect(seen.has("一个用来做设计的、非常非常长的文件")).toBe(false);
  });

  it("slides a word along its line when it stays on it", () => {
    const frames = travelKeyframes(
      { height: 25, left: 300, top: 100 },
      { height: 25, left: 100, top: 101 }
    );
    expect(frames).toHaveLength(2);
    expect(frames[0]?.transform).toBe("translate(200px, -1px)");
    expect(frames.some((frame) => frame.opacity !== undefined)).toBe(false);
  });

  it("sends a word down the page off the line's end and in from the start", () => {
    const frames = travelKeyframes(
      { height: 25, left: 600, top: 100 },
      { height: 25, left: 40, top: 125 }
    );
    expect(frames.map((frame) => frame.transform)).toEqual([
      "translate(560px, -25px)",
      // Exits rightward along its old line...
      "translate(580px, -25px)",
      // ...and arrives from the left on its new one, never moving diagonally
      // while it can be seen.
      "translate(-20px, 0)",
      "translate(0, 0)",
    ]);
    expect(frames.map((frame) => frame.opacity)).toEqual([1, 0, 0, 1]);
  });

  it("sends a word up the page backwards", () => {
    const frames = travelKeyframes(
      { height: 25, left: 40, top: 125 },
      { height: 25, left: 600, top: 100 }
    );
    expect(frames[1]?.transform).toBe("translate(-580px, 25px)");
    expect(frames[2]?.transform).toBe("translate(20px, 0)");
  });
});

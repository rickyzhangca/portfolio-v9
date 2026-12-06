import { describe, expect, it } from "vitest";
import type { TranslationDraftBlock } from "@/lib/translation-drafts";
import { TranslationAnimator } from "./translation-animator";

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
  it("starts from the source, in the source's order", () => {
    const visual = document.createElement("span");
    const animator = new TranslationAnimator(visual, block, "en", "cn", 1);
    animator.tick(0);
    expect(visual.textContent).toBe(
      "However high its fidelity, a design file is still a simulator."
    );
  });

  it("drafts word for word before it reorders", () => {
    const visual = document.createElement("span");
    const animator = new TranslationAnimator(visual, block, "en", "cn", 1);
    play(animator, 700);
    expect(chunkTexts(visual)).toEqual([
      "无论 多 高 它的 保真度，",
      "一个 设计 文件",
      "是 仍然 一个 模拟器。",
    ]);
    expect(visual.querySelector("[data-phase='literal']")).not.toBeNull();
  });

  it("moves the chunks into the target's order word by word, then lands", () => {
    const visual = document.createElement("span");
    const animator = new TranslationAnimator(visual, block, "en", "cn", 1);
    play(animator, 1150);
    expect(chunkTexts(visual)).toEqual([
      "一个 设计 文件",
      "无论 多 高 它的 保真度，",
      "是 仍然 一个 模拟器。",
    ]);
    expect(visual.querySelector("[data-phase='reorder']")).not.toBeNull();
    expect(
      visual.querySelectorAll(".translation-token").length
    ).toBeGreaterThan(3);
    expect(animator.tick(animator.duration)).toBe(false);
    expect(visual.textContent).toBe("设计文件再怎么高保真，也只是一个模拟器。");
    expect(visual.querySelector(".translation-token")).toBeNull();
  });

  it("skips the reorder when both languages share an order", () => {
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
    const phases = new Set<string>();
    for (let elapsed = 0; elapsed <= animator.duration; elapsed += 16) {
      animator.tick(elapsed);
      for (const chunk of visual.querySelectorAll<HTMLElement>(
        ".translation-chunk"
      )) {
        phases.add(chunk.dataset.phase ?? "");
      }
    }
    expect(phases.has("reorder")).toBe(false);
    expect(visual.textContent).toBe("设计文件再怎么高保真，也只是一个模拟器。");
  });
});

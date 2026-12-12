import { describe, expect, it } from "vitest";
import { queryReceiverProxies } from "./desk-proxies";
import { makeProxy, makeRect } from "./desk-proxies-test-helpers";

describe("desk proxy entrance shadows", () => {
  it("casts intra-stack receiver shadows from higher-z covers onto lower-z cards without reversing", () => {
    const stackItem = document.createElement("div");
    stackItem.className = "canvas-entrance-item";
    stackItem.style.zIndex = "8";

    const coverFrame = document.createElement("div");
    coverFrame.dataset.repulsionCardId = "writing-cover";
    coverFrame.style.zIndex = "5";
    const coverEl = document.createElement("div");
    coverFrame.appendChild(coverEl);

    const cardFrame = document.createElement("div");
    cardFrame.dataset.repulsionCardId = "article-1";
    cardFrame.style.zIndex = "3";
    const cardEl = document.createElement("div");
    cardFrame.appendChild(cardEl);

    stackItem.append(coverFrame, cardFrame);

    const rect = makeRect(100, 100, 240, 340);
    const linear = { a: 1, b: 0, c: 0, d: 1 };
    const coverProxy = makeProxy({
      bottomZ: 12,
      cx: 220,
      cy: 270,
      depth: 1.6,
      element: coverEl,
      halfH: 170,
      halfW: 120,
      itemRoot: stackItem,
      shape: "folder",
      topZ: 15,
      zIndex: 8,
    });
    const cardProxy = makeProxy({
      bottomZ: 4,
      cx: 228,
      cy: 270,
      depth: 1,
      element: cardEl,
      halfH: 162,
      halfW: 108,
      itemRoot: stackItem,
      shape: "box",
      topZ: 4.8,
      zIndex: 8,
    });

    // Cover casts onto the tucked card below it, with tight lip contact height.
    const ontoCard = queryReceiverProxies(
      cardEl,
      4.8,
      240,
      340,
      linear,
      rect,
      1,
      { x: 50, y: 200 },
      240,
      [coverProxy, cardProxy],
      1.6,
      // Intra-stack shadows stay active even when inter-item entrance is 0.
      () => 0
    );
    expect(ontoCard.proxies).toHaveLength(1);
    expect(ontoCard.proxies[0]?.shapeCode).toBe(1);
    expect(ontoCard.proxies[0]?.bottomZ).toBeCloseTo(6.3, 4);
    expect(ontoCard.entrancePending).toBeUndefined();

    // Tucked card never casts upward onto the folder cover.
    const ontoCover = queryReceiverProxies(
      coverEl,
      15,
      240,
      340,
      linear,
      rect,
      1,
      { x: 50, y: 200 },
      240,
      [coverProxy, cardProxy]
    );
    expect(ontoCover.proxies).toHaveLength(0);
  });

  it("suppresses inter-item receiver shadows while entranceAlpha is below 1 and flags pending", () => {
    const receiverItem = document.createElement("div");
    receiverItem.className = "canvas-entrance-item";
    receiverItem.style.zIndex = "5";
    const receiver = document.createElement("div");
    receiverItem.appendChild(receiver);

    const casterItem = document.createElement("div");
    casterItem.className = "canvas-entrance-item";
    casterItem.style.zIndex = "10";
    const casterProxy = makeProxy({
      cx: 200,
      cy: 200,
      itemRoot: casterItem,
      zIndex: 10,
    });
    const rect = makeRect(100, 100, 240, 360);
    const linear = { a: 1, b: 0, c: 0, d: 1 };

    const waiting = queryReceiverProxies(
      receiver,
      12.8,
      240,
      360,
      linear,
      rect,
      1,
      { x: 50, y: 50 },
      240,
      [casterProxy],
      1.6,
      () => 0
    );
    expect(waiting.proxies).toHaveLength(0);
    expect(waiting.entrancePending).toBe(true);

    const midFade = queryReceiverProxies(
      receiver,
      12.8,
      240,
      360,
      linear,
      rect,
      1,
      { x: 50, y: 50 },
      240,
      [casterProxy],
      1.6,
      () => 0.4
    );
    expect(midFade.proxies).toHaveLength(1);
    expect(midFade.proxies[0]?.depthOpacity).toBeCloseTo(0.4, 4);
    expect(midFade.entrancePending).toBe(true);
  });
});

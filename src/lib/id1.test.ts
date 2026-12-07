import { describe, expect, it } from "vitest";
import {
  easeToward,
  getId1Readout,
  getPaddleX,
  ID1_BAKE_FRAME,
  ID1_BUTTON_GAP,
  ID1_COPY,
  ID1_EDGE_ROLL,
  ID1_MAIL,
  ID1_PADDLES,
  ID1_POCKET,
  ID1_RADIUS,
  ID1_SCREEN,
  ID1_SIZE,
  ID1_THICKNESS,
  ID1_TRAVEL,
  ID1_WALL,
  ID1_WORDMARK_X,
  ID1_WORDMARK_Y,
} from "./id1";

const SOURCE = {
  email: "ricky.zhang@queensu.ca",
  links: {
    github: "https://github.com/rickyzhangca",
    linkedin: "https://www.linkedin.com/in/ricky-zhang/",
    twitter: "https://x.com/rickyrickyriri",
  },
};

describe("getId1Readout", () => {
  it.each([
    [null, "ricky.zhang@queensu.ca"],
    ["screen", "ricky.zhang@queensu.ca"],
    ["copy", "COPY EMAIL"],
    ["mail", "SEND MAIL ↗"],
    ["linkedin", "/in/ricky-zhang ↗"],
    ["twitter", "@rickyrickyriri ↗"],
    ["github", "@rickyzhangca ↗"],
  ] as const)("reads %s as %s", (control, text) => {
    expect(getId1Readout(control, null, SOURCE)).toBe(text);
  });

  it("lets a copy notice win over any hovered control", () => {
    expect(getId1Readout("github", "copied", SOURCE)).toBe("COPIED");
    expect(getId1Readout("copy", "failed", SOURCE)).toBe("COPY FAILED");
  });
});

describe("ID-9 geometry", () => {
  it("locks every bezel wall and inter-zone gap to the strict 11px modular grid", () => {
    expect(ID1_WALL).toBe(11);
    expect(ID1_SCREEN.x).toBe(ID1_WALL);
    expect(ID1_SCREEN.y).toBe(ID1_WALL);
    expect(ID1_POCKET.y).toBe(ID1_WALL);
    // Stacked TX-6 button column: top bore aligned with ID1_WALL, bottom bore ID1_WALL from bottom.
    expect(ID1_COPY.cx).toBe(ID1_MAIL.cx);
    expect(ID1_COPY.cy - ID1_COPY.holeRadius).toBe(ID1_WALL);
    expect(ID1_SIZE.height - (ID1_MAIL.cy + ID1_MAIL.holeRadius)).toBe(
      ID1_WALL
    );
    expect(
      ID1_MAIL.cy - ID1_MAIL.holeRadius - (ID1_COPY.cy + ID1_COPY.holeRadius)
    ).toBe(ID1_BUTTON_GAP);
    // Horizontal gaps: left column -> TX-6 button column -> paddle pocket.
    const leftEdgeOfBore = ID1_COPY.cx - ID1_COPY.holeRadius;
    const rightEdgeOfBore = ID1_COPY.cx + ID1_COPY.holeRadius;
    expect(leftEdgeOfBore - (ID1_SCREEN.x + ID1_SCREEN.width)).toBe(ID1_WALL);
    expect(ID1_POCKET.x - rightEdgeOfBore).toBe(ID1_WALL);
    // Wordmark aligned with inner OLED panel and bottom TX-6 button axis.
    expect(ID1_WORDMARK_X).toBe(ID1_WALL + 4);
    expect(ID1_WORDMARK_Y).toBe(ID1_MAIL.cy);
  });

  it("runs three equal-width paddles flush to the chassis's right and bottom edges", () => {
    expect(ID1_PADDLES.count).toBe(3);
    const last = getPaddleX(ID1_PADDLES.count - 1);
    expect(last + ID1_PADDLES.width).toBeCloseTo(ID1_SIZE.width);
    expect(ID1_PADDLES.y + ID1_PADDLES.height).toBeCloseTo(ID1_SIZE.height);
    // Razor-thin 1px slits between keys, U-channel gaps at the pocket walls.
    expect(ID1_PADDLES.slit).toBe(1);
    expect(getPaddleX(1) - getPaddleX(0)).toBe(
      ID1_PADDLES.width + ID1_PADDLES.slit
    );
    expect(ID1_PADDLES.x - ID1_POCKET.x).toBeCloseTo(ID1_POCKET.leftGap);
    expect(ID1_PADDLES.y - ID1_POCKET.y).toBeCloseTo(ID1_POCKET.topGap);
  });

  it("presses a paddle no lower than the desk", () => {
    const bottom = ID1_THICKNESS - ID1_PADDLES.depth;
    expect(bottom - ID1_TRAVEL.paddlePressed).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeGreaterThan(ID1_POCKET.floor);
  });

  it("stacks two matching proud TX-6 circular buttons (Copy top, Mail bottom) in 30px CNC bores", () => {
    for (const btn of [ID1_COPY, ID1_MAIL]) {
      expect(btn.holeRadius * 2).toBe(30);
      expect(btn.size).toBeCloseTo(29.1);
      expect(btn.holeRadius - btn.radius).toBeCloseTo(0.45);
      expect(btn.proud).toBe(2.5);
      expect(btn.bevel).toBe(1.3);
    }
  });

  it("bakes the 90° plan face with a margin and zero front-wall overhang", () => {
    expect(ID1_BAKE_FRAME.x).toBeLessThan(0);
    expect(ID1_BAKE_FRAME.y).toBeLessThan(0);
    expect(ID1_BAKE_FRAME.width).toBe(ID1_SIZE.width - ID1_BAKE_FRAME.x * 2);
    expect(ID1_BAKE_FRAME.height).toBe(ID1_SIZE.height - ID1_BAKE_FRAME.y * 2);
  });

  it("fits the address on one line of the display's 2.5D obsidian glass", () => {
    const glass =
      ID1_SCREEN.width - 2 * (ID1_SCREEN.chamfer + ID1_SCREEN.ledge);
    expect(ID1_SCREEN.chamfer).toBe(1.4);
    expect(ID1_SCREEN.ledge).toBe(0);
    // Matrix Sans Raster sets the address ~12.2em wide at 13px; fallback monospace 0.6em/char.
    expect(12.2 * 13).toBeLessThan(glass - 16);
    expect(SOURCE.email.length * 0.6 * 13).toBeLessThan(glass - 16);
  });

  it("keeps concentric outer corners, crisp 1.55px TX-6 CNC chamfer and tight paddle corners", () => {
    expect(ID1_RADIUS).toBe(11.5);
    expect(ID1_EDGE_ROLL).toBe(1.55);
    expect(ID1_EDGE_ROLL).toBeLessThan(ID1_RADIUS);
    expect(ID1_PADDLES.radius).toBeLessThanOrEqual(1);
    expect(ID1_PADDLES.depth).toBeLessThan(ID1_THICKNESS / 2);
  });
});

describe("easeToward", () => {
  it("lands exactly on its target so the lamp can sleep", () => {
    let value = 3;
    for (let frame = 0; frame < 60; frame += 1) {
      value = easeToward(value, 0, 40, 1 / 60);
    }
    expect(value).toBe(0);
  });
});

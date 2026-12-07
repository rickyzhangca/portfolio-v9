import { describe, expect, it } from "vitest";
import {
  easeToward,
  getId1Readout,
  getLedLevel,
  getPaddleX,
  ID1_BAKE_FRAME,
  ID1_COPY,
  ID1_EDGE_ROLL,
  ID1_LED,
  ID1_LED_ARMED,
  ID1_LED_BLIP_PEAK,
  ID1_LED_DIP_LEVEL,
  ID1_LED_DIP_MS,
  ID1_LED_FLASH_PEAK,
  ID1_LED_RISE_MS,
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
} from "./id1";

const SOURCE = { email: "ricky.zhang@queensu.ca" };

describe("getId1Readout", () => {
  it.each([
    [null, "ricky.zhang@queensu.ca"],
    ["screen", "ricky.zhang@queensu.ca"],
    ["copy", "COPY ADDRESS"],
    ["mail", "SEND MAIL ↗"],
    ["linkedin", "LINKEDIN ↗"],
    ["twitter", "TWITTER ↗"],
    ["github", "GITHUB ↗"],
  ] as const)("reads %s as %s", (control, text) => {
    expect(getId1Readout(control, null, SOURCE)).toBe(text);
  });

  it("lets a copy notice win over any hovered control", () => {
    expect(getId1Readout("github", "copied", SOURCE)).toBe("COPIED");
    expect(getId1Readout("copy", "failed", SOURCE)).toBe("COPY FAILED");
  });
});

describe("ID-1 geometry", () => {
  it("locks every bezel wall and inter-zone gap to the strict 11px modular grid", () => {
    expect(ID1_WALL).toBe(11);
    expect(ID1_SCREEN.x).toBe(ID1_WALL);
    expect(ID1_SCREEN.y).toBe(ID1_WALL);
    expect(ID1_POCKET.y).toBe(ID1_WALL);
    // Vertical gap between screen and bottom control row, and bottom wall.
    expect(ID1_COPY.y - (ID1_SCREEN.y + ID1_SCREEN.height)).toBe(ID1_WALL);
    expect(ID1_SIZE.height - (ID1_COPY.y + ID1_COPY.size)).toBe(ID1_WALL);
    // Horizontal gaps: left column -> mail bore -> paddle pocket.
    const leftEdgeOfMailBore = ID1_MAIL.cx - ID1_MAIL.holeRadius;
    const rightEdgeOfMailBore = ID1_MAIL.cx + ID1_MAIL.holeRadius;
    expect(leftEdgeOfMailBore - (ID1_SCREEN.x + ID1_SCREEN.width)).toBe(
      ID1_WALL
    );
    expect(ID1_POCKET.x - rightEdgeOfMailBore).toBe(ID1_WALL);
    // Mail bore top and bottom margins are exact 2 x WALL.
    expect(ID1_MAIL.cy - ID1_MAIL.holeRadius).toBe(ID1_WALL * 2);
    expect(ID1_SIZE.height - (ID1_MAIL.cy + ID1_MAIL.holeRadius)).toBe(
      ID1_WALL * 2
    );
    // Optical wordmark inset aligned with inner OLED active panel.
    expect(ID1_WORDMARK_X).toBe(ID1_WALL + 5);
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

  it("sits the 22px concave copy button inside a hairline circular gap, right-aligned under the display", () => {
    expect(ID1_COPY.size).toBe(ID1_WALL * 2);
    expect(ID1_COPY.x + ID1_COPY.size).toBe(ID1_SCREEN.x + ID1_SCREEN.width);
    expect(ID1_COPY.y + ID1_COPY.size / 2).toBe(
      (ID1_SCREEN.y + ID1_SCREEN.height + ID1_SIZE.height) / 2
    );
    const gap = ID1_COPY.holeRadius - ID1_COPY.size / 2;
    expect(gap).toBeGreaterThan(0.5);
    expect(gap).toBeLessThanOrEqual(0.8);
  });

  it("sits the proud TX-6 circular mail button inside a tight 0.45px CNC bore", () => {
    expect(ID1_MAIL.holeRadius * 2).toBe(42);
    expect(ID1_MAIL.size).toBeCloseTo(41.1);
    expect(ID1_MAIL.holeRadius - ID1_MAIL.radius).toBeCloseTo(0.45);
    expect(ID1_MAIL.proud).toBe(2.6);
    expect(ID1_MAIL.bevel).toBe(1.4);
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

  it("keeps the flush LED disc clear of the copy button's hairline ring", () => {
    const copyCenterX = ID1_COPY.x + ID1_COPY.size / 2;
    const edgeGap =
      copyCenterX - ID1_COPY.holeRadius - (ID1_LED.x + ID1_LED.size / 2);
    expect(edgeGap).toBeGreaterThan(5);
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

describe("getLedLevel", () => {
  it("rests completely off when idle without a blip or flash", () => {
    expect(getLedLevel(false, null, null)).toBe(0);
  });

  it("stays steadily lit at ID1_LED_ARMED while hovered without an active pulse", () => {
    expect(getLedLevel(true, null, null)).toBe(ID1_LED_ARMED);
  });

  it("dips briefly then peaks above steady glow on control switch, settling onto exact ID1_LED_ARMED", () => {
    // Crisp micro-shutter wink during 0..38ms.
    expect(getLedLevel(true, 0, null)).toBe(ID1_LED_DIP_LEVEL);
    expect(getLedLevel(true, ID1_LED_DIP_MS - 1, null)).toBe(ID1_LED_DIP_LEVEL);
    // Snappy rise to peak > steady baseline by 90ms.
    expect(getLedLevel(true, ID1_LED_RISE_MS - 1, null)).toBeGreaterThan(
      ID1_LED_ARMED
    );
    expect(getLedLevel(true, ID1_LED_RISE_MS, null)).toBeCloseTo(
      ID1_LED_BLIP_PEAK
    );
    // Decays smoothly and clamps exactly to ID1_LED_ARMED so the lamp sleeps.
    expect(getLedLevel(true, ID1_LED_RISE_MS + 100, null)).toBeGreaterThan(
      ID1_LED_ARMED
    );
    expect(getLedLevel(true, 1000, null)).toBe(ID1_LED_ARMED);
    // And settles back to exact 0 if the pointer already left.
    expect(getLedLevel(false, 1000, null)).toBe(0);
  });

  it("flashes immediately to 1.0 on click/copy and settles cleanly onto baseline", () => {
    expect(getLedLevel(false, null, 0)).toBe(ID1_LED_FLASH_PEAK);
    // Click flash beats a simultaneous switch dip.
    expect(getLedLevel(true, 10, 0)).toBe(ID1_LED_FLASH_PEAK);
    expect(getLedLevel(true, null, 200)).toBeGreaterThan(ID1_LED_ARMED);
    expect(getLedLevel(true, null, 2000)).toBe(ID1_LED_ARMED);
    expect(getLedLevel(false, null, 2000)).toBe(0);
  });
});

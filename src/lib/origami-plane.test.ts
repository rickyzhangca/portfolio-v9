import { describe, expect, it } from "vitest";
import {
  ARROWHEAD_MODEL,
  BASIC_DART_MESH,
  BASIC_DART_MODEL,
  DART_SHEET_LENGTH,
  DART_SHEET_WIDTH,
  evaluateOrigamiMesh,
  PLANE_HEIGHT,
  PLANE_REST_ROTATE_DEG,
  PLANE_WIDTH,
} from "./origami-plane";
import {
  buildPlaneMatrix,
  HOVER_LOCAL_POSE,
  PLANE_LANDING_DURATION_MS,
  PLANE_TAKEOFF_DURATION_MS,
  REST_LOCAL_POSE,
  REST_ROLL_RAD,
  sampleHoverChargePose,
  sampleLandingFlight,
  sampleTakeoffFlight,
  stepLocalPlanePose,
} from "./plane-flight";

describe("Basic Dart rigid-origami engine", () => {
  it("unfolds cleanly to a flat 8.5x11 rectangular sheet at foldProgress = 0", () => {
    const flat = evaluateOrigamiMesh(BASIC_DART_MODEL, 0);
    expect(flat.bounds.minZ).toBe(0);
    expect(flat.bounds.maxZ).toBeCloseTo(0, 5);
    expect(flat.bounds.maxX - flat.bounds.minX).toBeCloseTo(
      DART_SHEET_LENGTH,
      2
    );
    expect(flat.bounds.maxY - flat.bounds.minY).toBeCloseTo(
      DART_SHEET_WIDTH,
      2
    );
  });

  it("folds into symmetric Basic Dart proportions inside its local card bounds", () => {
    const { bounds } = BASIC_DART_MESH;
    expect(bounds.minZ).toBe(0);
    expect(bounds.maxZ).toBeGreaterThan(50);
    expect(bounds.minX).toBeGreaterThan(0);
    expect(bounds.maxX).toBeLessThan(PLANE_WIDTH);
    expect(bounds.minY).toBeGreaterThan(0);
    expect(bounds.maxY).toBeLessThan(PLANE_HEIGHT);
    expect((bounds.minY + bounds.maxY) * 0.5).toBeCloseTo(
      PLANE_HEIGHT * 0.5,
      3
    );
  });

  it("folds Arrowhead (#58) from the exact same 8.5x11 sheet with a broader delta span", () => {
    const flat = evaluateOrigamiMesh(ARROWHEAD_MODEL, 0);
    expect(flat.bounds.minZ).toBe(0);
    expect(flat.bounds.maxZ).toBeCloseTo(0, 5);
    expect(flat.bounds.maxX - flat.bounds.minX).toBeCloseTo(
      DART_SHEET_LENGTH,
      2
    );
    expect(flat.bounds.maxY - flat.bounds.minY).toBeCloseTo(
      DART_SHEET_WIDTH,
      2
    );

    const folded = evaluateOrigamiMesh(ARROWHEAD_MODEL, 1);
    const arrowSpan = folded.bounds.maxY - folded.bounds.minY;
    const arrowLen = folded.bounds.maxX - folded.bounds.minX;
    const dartSpan = BASIC_DART_MESH.bounds.maxY - BASIC_DART_MESH.bounds.minY;
    const dartLen = BASIC_DART_MESH.bounds.maxX - BASIC_DART_MESH.bounds.minX;
    expect(arrowSpan).toBeGreaterThan(dartSpan + 18);
    expect(arrowLen).toBeLessThan(dartLen - 60);
    expect(folded.bounds.minZ).toBe(0);
    expect(folded.bounds.maxY).toBeLessThan(PLANE_HEIGHT);
    expect(folded.bounds.maxX).toBeLessThan(PLANE_WIDTH);
  });

  it("stays watertight with zero paper tearing across every intermediate fold step", () => {
    for (const model of [ARROWHEAD_MODEL, BASIC_DART_MODEL]) {
      for (let step = 0; step <= 20; step += 1) {
        const mesh = evaluateOrigamiMesh(model, step / 20);
        for (let i = 0; i < mesh.vertices.length; i += 1) {
          for (let j = i + 1; j < mesh.vertices.length; j += 1) {
            const u1 = mesh.vertices[i].uv;
            const u2 = mesh.vertices[j].uv;
            if (Math.hypot(u1[0] - u2[0], u1[1] - u2[1]) < 1e-5) {
              const p1 = mesh.vertices[i].position;
              const p2 = mesh.vertices[j].position;
              const dist = Math.hypot(
                p1[0] - p2[0],
                p1[1] - p2[1],
                p1[2] - p2[2]
              );
              // Shared flat-sheet vertices may only separate by sub-2px paper thickness, never tear!
              expect(dist).toBeLessThan(2.0);
            }
          }
        }
      }
    }
  });
});

describe("Cinematic 3D takeoff & landing flight trajectories", () => {
  const viewport = { height: 900, width: 1440 };
  const start = { x: 820, y: 720 };

  it("builds an orthonormal 3x3 rotation matrix that lifts +x nose toward +z", () => {
    const m = buildPlaneMatrix(-0.24, 0.33, -0.14);
    const r0 = [m[0], m[1], m[2]];
    const r1 = [m[3], m[4], m[5]];
    const r2 = [m[6], m[7], m[8]];
    const dot = (a: number[], b: number[]) =>
      a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

    expect(dot(r0, r0)).toBeCloseTo(1, 6);
    expect(dot(r1, r1)).toBeCloseTo(1, 6);
    expect(dot(r2, r2)).toBeCloseTo(1, 6);
    expect(dot(r0, r1)).toBeCloseTo(0, 6);
    expect(dot(r0, r2)).toBeCloseTo(0, 6);
    expect(dot(r1, r2)).toBeCloseTo(0, 6);
    const [noseZ] = r2;
    expect(noseZ).toBeGreaterThan(0.3);
  });

  it("sweeps counter-clockwise around the viewport while climbing toward the camera", () => {
    const f0 = sampleTakeoffFlight(0, start, viewport, HOVER_LOCAL_POSE);
    const fRight = sampleTakeoffFlight(
      PLANE_TAKEOFF_DURATION_MS * 0.34,
      start,
      viewport,
      HOVER_LOCAL_POSE
    );
    const fTop = sampleTakeoffFlight(
      PLANE_TAKEOFF_DURATION_MS * 0.52,
      start,
      viewport,
      HOVER_LOCAL_POSE
    );
    const fLeft = sampleTakeoffFlight(
      PLANE_TAKEOFF_DURATION_MS * 0.78,
      start,
      viewport,
      HOVER_LOCAL_POSE
    );
    const fEnd = sampleTakeoffFlight(
      PLANE_TAKEOFF_DURATION_MS,
      start,
      viewport,
      HOVER_LOCAL_POSE
    );

    const projectX = (pose: { x: number; z: number }) =>
      viewport.width * 0.5 +
      (pose.x - viewport.width * 0.5) * (1000 / (1000 - pose.z));
    const projectY = (pose: { y: number; z: number }) =>
      viewport.height * 0.5 +
      (pose.y - viewport.height * 0.5) * (1000 / (1000 - pose.z));

    expect(projectX(fRight)).toBeGreaterThan(start.x);
    expect(projectY(fTop)).toBeLessThan(viewport.height * 0.3);
    expect(projectX(fLeft)).toBeLessThan(viewport.width * 0.3);
    expect(fEnd.z).toBeGreaterThan(fLeft.z);
    expect(fLeft.z).toBeGreaterThan(fRight.z);
    expect(fRight.z).toBeGreaterThan(f0.z);
    expect(fEnd.opacity).toBe(0);
    expect(fEnd.shadowOpacity).toBe(0);
  });

  it("descends from the clouds and lands exactly on the desk target & resting heading", () => {
    const startLand = sampleLandingFlight(0, start, viewport);
    const midLand = sampleLandingFlight(
      PLANE_LANDING_DURATION_MS * 0.5,
      start,
      viewport
    );
    const endLand = sampleLandingFlight(
      PLANE_LANDING_DURATION_MS,
      start,
      viewport
    );

    expect(startLand.z).toBeGreaterThan(400);
    expect(startLand.opacity).toBe(0);
    expect(midLand.opacity).toBe(1);
    expect(midLand.z).toBeLessThan(startLand.z);

    expect(endLand.x).toBeCloseTo(start.x, 4);
    expect(endLand.y).toBeCloseTo(start.y, 4);
    expect(endLand.z).toBe(0);
    expect(endLand.yaw).toBeCloseTo((PLANE_REST_ROTATE_DEG * Math.PI) / 180, 5);
    expect(endLand.pitch).toBe(0);
    expect(endLand.roll).toBeCloseTo(REST_ROLL_RAD, 5);
    expect(endLand.opacity).toBe(1);
    expect(endLand.shadowOpacity).toBe(1);
  });

  it("self-rights off its side-lean rest and climbs into mid-air during sustained hover", () => {
    const startHover = sampleHoverChargePose(0);
    const stage1 = sampleHoverChargePose(0.4);
    const midAir = sampleHoverChargePose(1.5);

    expect(startHover.roll).toBeCloseTo(REST_ROLL_RAD, 5);
    expect(stage1.lift).toBeGreaterThan(20);
    expect(Math.abs(stage1.roll)).toBeLessThan(Math.abs(REST_ROLL_RAD) * 0.4);
    expect(midAir.lift).toBeGreaterThan(stage1.lift + 25);
    expect(midAir.shadowOpacity).toBeLessThan(stage1.shadowOpacity);
  });

  it("snaps local hover poses back to exact rest for lamp-idle sleep", () => {
    let pose = HOVER_LOCAL_POSE;
    for (let i = 0; i < 140; i += 1) {
      pose = stepLocalPlanePose(pose, REST_LOCAL_POSE, 1 / 60);
    }
    expect(pose).toEqual(REST_LOCAL_POSE);
  });
});

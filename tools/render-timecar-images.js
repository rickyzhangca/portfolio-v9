import { Matrix3, Vector3 } from "three";
import { SIZE } from "./render-timecar-scene.js";

const coverageOf = (pixels, index) => 255 / Math.max(pixels[index + 3], 1);

export const encodeTimecarPasses = ({
  camera,
  normals,
  photo,
  plain,
  surface,
}) => {
  // Crop to the car plus a margin. Pixels read back bottom-up.
  const at = (x, y) => ((SIZE - 1 - y) * SIZE + x) * 4;
  let left = SIZE;
  let top = SIZE;
  let right = 0;
  let bottom = 0;
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      if (plain[at(x, y) + 3] > 2) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  const margin = Math.round(SIZE * 0.01);
  left = Math.max(0, left - margin);
  top = Math.max(0, top - margin);
  right = Math.min(SIZE - 1, right + margin);
  bottom = Math.min(SIZE - 1, bottom + margin);
  const width = right - left + 1;
  const height = bottom - top + 1;
  const toPng = (fill) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error(
        "A 2D canvas context is required to encode timecar passes"
      );
    }
    const image = context.createImageData(width, height);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        fill(image.data, (y * width + x) * 4, at(x + left, y + top));
      }
    }
    context.putImageData(image, 0, 0);
    return canvas.toDataURL("image/png");
  };

  const out = {};
  out.beauty = toPng((data, index, source) => {
    const alpha = plain[source + 3];
    const scale = photo[source + 3] < 255 && alpha > 0 ? 255 / alpha : 1;
    for (let channel = 0; channel < 3; channel += 1) {
      data[index + channel] = Math.min(255, photo[source + channel] * scale);
    }
    data[index + 3] = alpha;
  });
  // View-space normals to world, then to the desk: x right, y towards
  // the screen's bottom (world +Z), z up (world +Y).
  const deskFromView = new Matrix3().setFromMatrix4(camera.matrixWorld);
  const normal = new Vector3();
  out.normal = toPng((data, index, source) => {
    const unblend = coverageOf(normals, source);
    normal
      .set(
        (normals[source] * unblend) / 127.5 - 1,
        (normals[source + 1] * unblend) / 127.5 - 1,
        (normals[source + 2] * unblend) / 127.5 - 1
      )
      .applyMatrix3(deskFromView)
      .normalize();
    data[index] = Math.round((normal.x * 0.5 + 0.5) * 255);
    data[index + 1] = Math.round((normal.z * 0.5 + 0.5) * 255);
    data[index + 2] = Math.round((normal.y * 0.5 + 0.5) * 255);
    data[index + 3] = plain[source + 3];
  });
  out.material = toPng((data, index, source) => {
    const unblend = coverageOf(surface, source);
    for (let channel = 0; channel < 3; channel += 1) {
      data[index + channel] = Math.min(
        255,
        surface[source + channel] * unblend
      );
    }
    data[index + 3] = plain[source + 3];
  });
  return out;
};

import {
  BAG_BACK_OVERHANG,
  BAG_BACK_STRIP,
  BAG_HEIGHT,
  BAG_WIDTH,
  FILM_COLS,
  FILM_ROWS,
} from "@/lib/swag-bag";
import { context2d } from "./swag-bag-renderer-canvas";
import { createBagPile } from "./swag-bag-renderer-pile";
import { createBagProgram } from "./swag-bag-renderer-program";
import type {
  BagFolds,
  BagPrint,
  SwagBagRenderer,
} from "./swag-bag-renderer-types";
import { setFrameUniforms } from "./swag-bag-renderer-uniforms";

export type {
  BagFolds,
  BagFrame,
  BagLight,
  BagPrint,
  SwagBagRenderer,
} from "./swag-bag-renderer-types";

/**
 * Draws the swag bag into a WebGL2 canvas sized to the bag (and the strip
 * above its zip into the frame's back canvas). Returns null where WebGL2 is
 * unavailable, so the caller keeps its DOM bag.
 */
export const createSwagBagRenderer = (
  canvas: HTMLCanvasElement,
  images: readonly CanvasImageSource[],
  aspects: readonly number[],
  print: BagPrint,
  folds: BagFolds
): SwagBagRenderer | null => {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    premultipliedAlpha: true,
  });
  if (!gl) {
    return null;
  }
  let lost = false;
  const handleLost = (event: Event) => {
    event.preventDefault();
    lost = true;
  };
  canvas.addEventListener("webglcontextlost", handleLost);

  const { locations, program, quad, textures, units, vao } = createBagProgram(
    gl,
    folds
  );
  const pile = createBagPile(gl, textures, images, aspects, print);

  const draw = (layer: number) => {
    gl.uniform1f(locations.layer, layer);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  return {
    destroy: () => {
      canvas.removeEventListener("webglcontextlost", handleLost);
      for (const texture of Object.values(textures)) {
        gl.deleteTexture(texture);
      }
      gl.deleteBuffer(quad);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    },
    isLost: () => lost || gl.isContextLost(),
    render: (frame) => {
      if (lost || gl.isContextLost()) {
        return;
      }
      const width = Math.round(BAG_WIDTH * frame.pixelScale);
      const height = Math.round(BAG_HEIGHT * frame.pixelScale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      pile.update(frame.pixelScale, frame.stickersVersion, frame.stickers);
      // biome-ignore lint/correctness/useHookAtTopLevel: WebGL, not a React hook.
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, textures.film);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        FILM_COLS,
        FILM_ROWS,
        gl.RED,
        gl.FLOAT,
        frame.film
      );
      units.forEach(([key], unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, textures[key]);
      });
      setFrameUniforms(gl, locations, frame);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);

      const { back } = frame;
      if (back) {
        // The whole bag in the strip above the zip, copied into the canvas
        // under the loose stickers while this frame's buffer is current,
        // below room for what comes out of the zip.
        const backStrip = Math.round(BAG_BACK_STRIP * frame.pixelScale);
        const overhang = Math.round(BAG_BACK_OVERHANG * frame.pixelScale);
        if (back.width !== width || back.height !== overhang + backStrip) {
          back.width = width;
          back.height = overhang + backStrip;
        }
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, height - backStrip, width, backStrip);
        gl.clear(gl.COLOR_BUFFER_BIT);
        draw(0);
        gl.disable(gl.SCISSOR_TEST);
        const backContext = context2d(back);
        backContext.setTransform(1, 0, 0, 1, 0, 0);
        backContext.clearRect(0, 0, width, overhang + backStrip);
        backContext.drawImage(
          canvas,
          0,
          0,
          width,
          backStrip,
          0,
          overhang,
          width,
          backStrip
        );
        // Stickers drawn up into the slit and out of the zip lie over the
        // back panel; the front lip, on the bag's own canvas, covers the
        // rest of them.
        for (const sticker of frame.stickers) {
          const reach = Math.hypot(sticker.halfWidth, sticker.halfHeight);
          if (sticker.y - reach < BAG_BACK_STRIP) {
            pile.drawSticker(
              backContext,
              sticker,
              frame.pixelScale,
              BAG_BACK_OVERHANG
            );
          }
        }
      }
      gl.clear(gl.COLOR_BUFFER_BIT);
      draw(back ? 1 : 0);
    },
  };
};

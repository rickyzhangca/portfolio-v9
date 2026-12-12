import {
  BAG_BACK_OVERHANG,
  BAG_BACK_STRIP,
  BAG_BOTTOM_SEAL,
  BAG_HEIGHT,
  BAG_RADIUS,
  BAG_SIDE_SEAL,
  BAG_SLIT_DEPTH,
  BAG_TITLE_BASELINE,
  BAG_TITLE_SIZE,
  BAG_TOP_SEAL,
  BAG_WIDTH,
  BAG_WINDOW,
  BAG_ZIP_BAND,
  BAG_ZIP_GAP,
  BAG_ZIP_Y,
  type BagSticker,
  FILM_CELL,
  FILM_COLS,
  FILM_ROWS,
} from "@/lib/swag-bag";
import { SWAG_BAG_FRAGMENT, SWAG_BAG_VERTEX } from "./swag-bag-shader";

/** One frame's light, in the bag's local px and linear colour. */
export interface BagLight {
  /**
   * Diffuse fill on the stickers, ink and the bag's inside. Kept apart from
   * `env`: at night the foil mirrors a dim room, but the stickers still get
   * the studio's overhead fill like every other lit surface.
   */
  ambient: readonly [number, number, number];
  /**
   * The night's horizon tube in local px (`z` its height), how far into the
   * night the room is (0..1) and the rig's glow.
   */
  strip: {
    a: { x: number; y: number; z: number };
    b: { x: number; y: number; z: number };
    glow: number;
    night: number;
    /** Screen px per local px. */
    scale: number;
  };
  /** Ambient strength of the studio room, 1 by day. */
  env: number;
  envTint: readonly [number, number, number];
  keyColor: readonly [number, number, number];
  /** The key light's position; z is its height above the desk. */
  keyPosition: { x: number; y: number; z: number };
  /**
   * The studio rig's `look`: the horizon strip's colour-temperature tint
   * (rgb) and the render pass (w, 1 draws the film's normals as colour).
   */
  look: readonly [number, number, number, number];
}

export interface BagFrame {
  /**
   * The canvas under the loose stickers. It gets the strip above the
   * parting zip, so stickers rise out of the slit over the back half of the
   * zip and under the front half. Without it the whole bag is one canvas.
   */
  back: HTMLCanvasElement | null;
  film: Float32Array;
  fill: number;
  finger: { amount: number; x: number; y: number };
  light: BagLight;
  /** Device px per local px. */
  pixelScale: number;
  /** Stickers in the bag, bottom of the pile first. */
  stickers: readonly BagSticker[];
  stickersVersion: number;
  /** How far each zip segment has parted (see `swag-zip`). */
  zipProfile: Float32Array;
}

export interface BagPrint {
  title: string;
}

/**
 * The film's folds, baked in Blender: grey, one texel per `cell` local px,
 * mid grey 0 and `levels` grey levels per px.
 */
export interface BagFolds {
  cell: number;
  image: HTMLImageElement;
  levels: number;
}

export interface SwagBagRenderer {
  destroy: () => void;
  /** Whether the context was lost; the caller falls back to the DOM bag. */
  isLost: () => boolean;
  render: (frame: BagFrame) => void;
}

/** Contents are drawn at most this many device px per local px. */
const MAX_CONTENT_SCALE = 2;
/** Pictures are drawn this tall, then scaled to each pile sticker. */
const STICKER_BITMAP_HEIGHT = 60;
/**
 * Loose stickers lie on each other with almost no gap: each casts a small,
 * soft shadow onto what lies under it, down and right like the key light.
 * In bitmap px (60 tall), so it scales with the sticker.
 */
const STICKER_SHADOW = { alpha: 0.34, blur: 2.2, x: 0.7, y: 1.2 } as const;
const TITLE_MIN_SIZE = 11;
const TITLE_TRACKING = "-0.35px";
const INK = "#121212";

type Canvas2D = CanvasRenderingContext2D;

const createCanvas = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
};

const context2d = (canvas: HTMLCanvasElement) => {
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("2D canvas unavailable");
  }
  return context;
};

const setLetterSpacing = (context: Canvas2D, spacing: string) => {
  if ("letterSpacing" in context) {
    (context as Canvas2D & { letterSpacing: string }).letterSpacing = spacing;
  }
};

/** Rasterises the title, ink on transparent: alpha is where the ink lies. */
const drawPrint = (context: Canvas2D, scale: number, { title }: BagPrint) => {
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.textBaseline = "alphabetic";
  context.fillStyle = INK;
  setLetterSpacing(context, TITLE_TRACKING);
  let size = BAG_TITLE_SIZE;
  const font = () => `700 ${size}px Inter, sans-serif`;
  context.font = font();
  while (
    size > TITLE_MIN_SIZE &&
    context.measureText(title).width > BAG_WINDOW.width
  ) {
    size -= 0.5;
    context.font = font();
  }
  context.fillText(title, BAG_WINDOW.x, BAG_TITLE_BASELINE);
  setLetterSpacing(context, "0px");
};

interface StickerBitmap {
  color: HTMLCanvasElement;
  /** The soft shadow, padded by `pad` bitmap px all round. */
  shadow: HTMLCanvasElement;
}

const SHADOW_PAD = STICKER_SHADOW.blur * 3;

const createStickerBitmap = (
  image: CanvasImageSource,
  width: number,
  height: number,
  scale: number
): StickerBitmap => {
  const color = createCanvas(width * scale, height * scale);
  const colorContext = context2d(color);
  colorContext.imageSmoothingQuality = "high";
  colorContext.drawImage(image, 0, 0, color.width, color.height);
  // The silhouette is drawn far off the canvas and casts its shadow back
  // into place: canvas filters are not everywhere yet.
  const shadow = createCanvas(
    (width + SHADOW_PAD * 2) * scale,
    (height + SHADOW_PAD * 2) * scale
  );
  const shadowContext = context2d(shadow);
  const away = shadow.width + 64;
  shadowContext.shadowColor = `rgba(0,0,0,${STICKER_SHADOW.alpha})`;
  shadowContext.shadowBlur = STICKER_SHADOW.blur * scale * 2;
  shadowContext.shadowOffsetX = away;
  shadowContext.drawImage(
    color,
    SHADOW_PAD * scale - away,
    SHADOW_PAD * scale,
    color.width,
    color.height
  );
  return { color, shadow };
};

const compile = (gl: WebGL2RenderingContext, type: number, source: string) => {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error("Cannot create shader");
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Swag bag shader: ${log ?? "compile failed"}`);
  }
  return shader;
};

const createTexture = (gl: WebGL2RenderingContext) => {
  const texture = gl.createTexture();
  if (!texture) {
    throw new Error("Cannot create texture");
  }
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
};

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

  const program = gl.createProgram();
  const vertex = compile(gl, gl.VERTEX_SHADER, SWAG_BAG_VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, SWAG_BAG_FRAGMENT);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(
      `Swag bag program: ${gl.getProgramInfoLog(program) ?? "link failed"}`
    );
  }
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
    gl.STATIC_DRAW
  );
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const corner = gl.getAttribLocation(program, "aCorner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  // biome-ignore lint/correctness/useHookAtTopLevel: WebGL, not a React hook.
  gl.useProgram(program);
  const textures = {
    contents: createTexture(gl),
    film: createTexture(gl),
    folds: createTexture(gl),
    print: createTexture(gl),
  };
  const units: [keyof typeof textures, string][] = [
    ["film", "uFilm"],
    ["contents", "uContents"],
    ["print", "uPrint"],
    ["folds", "uFolds"],
  ];
  units.forEach(([, name], unit) => {
    gl.uniform1i(uniform(name), unit);
  });
  gl.uniform2f(uniform("uSize"), BAG_WIDTH, BAG_HEIGHT);
  gl.uniform2f(uniform("uGrid"), FILM_COLS, FILM_ROWS);
  gl.uniform1f(uniform("uCell"), FILM_CELL);
  gl.uniform4f(
    uniform("uWindow"),
    BAG_WINDOW.x,
    BAG_WINDOW.y,
    BAG_WINDOW.width,
    BAG_WINDOW.height
  );
  gl.uniform1f(uniform("uWindowRadius"), BAG_WINDOW.radius);
  gl.uniform4f(
    uniform("uSeals"),
    BAG_SIDE_SEAL,
    BAG_TOP_SEAL,
    BAG_BOTTOM_SEAL,
    BAG_RADIUS
  );
  gl.uniform4f(
    uniform("uZip"),
    BAG_ZIP_Y,
    BAG_ZIP_GAP,
    BAG_SLIT_DEPTH,
    BAG_ZIP_BAND
  );
  gl.uniform2f(
    uniform("uFoldGrid"),
    folds.image.naturalWidth,
    folds.image.naturalHeight
  );
  gl.uniform1f(uniform("uFoldCell"), folds.cell);
  gl.uniform1f(uniform("uFoldScale"), folds.levels);
  const locations = {
    ambient: uniform("uAmbient"),
    rigScale: uniform("uRigScale"),
    stripA: uniform("uStripA"),
    stripB: uniform("uStripB"),
    envTint: uniform("uEnvTint"),
    env: uniform("uEnv"),
    fill: uniform("uFill"),
    finger: uniform("uFinger"),
    keyColor: uniform("uKeyColor"),
    keyPosition: uniform("uKeyPos"),
    look: uniform("uLook"),
    layer: uniform("uLayer"),
    pixel: uniform("uPixel"),
    zipOpen: uniform("uZipOpen"),
    zipProfile: uniform("uZipProfile"),
  };

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, textures.film);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.R16F,
    FILM_COLS,
    FILM_ROWS,
    0,
    gl.RED,
    gl.FLOAT,
    null
  );

  // The folds are data: no colour conversion, no premultiplying.
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, textures.folds);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    folds.image
  );
  gl.pixelStorei(
    gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,
    gl.BROWSER_DEFAULT_WEBGL
  );

  const printCanvas = createCanvas(1, 1);
  const contentsCanvas = createCanvas(1, 1);
  let rasterScale = 0;
  let contentScale = 0;
  let bitmaps: StickerBitmap[] = [];
  let drawnStickersVersion = -1;

  const upload = (
    texture: WebGLTexture,
    unit: number,
    source: HTMLCanvasElement
  ) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  };

  const rasterise = (scale: number) => {
    rasterScale = scale;
    printCanvas.width = Math.round(BAG_WIDTH * scale);
    printCanvas.height = Math.round(BAG_HEIGHT * scale);
    drawPrint(context2d(printCanvas), scale, print);
    upload(textures.print, 2, printCanvas);

    const nextContentScale = Math.min(scale, MAX_CONTENT_SCALE);
    if (nextContentScale !== contentScale) {
      contentScale = nextContentScale;
      contentsCanvas.width = Math.round(BAG_WIDTH * contentScale);
      contentsCanvas.height = Math.round(BAG_HEIGHT * contentScale);
      bitmaps = images.map((image, index) =>
        createStickerBitmap(
          image,
          STICKER_BITMAP_HEIGHT * (aspects[index] ?? 1),
          STICKER_BITMAP_HEIGHT,
          contentScale
        )
      );
      drawnStickersVersion = -1;
    }
  };

  /** One sticker with its shadow, `scale` canvas px per bag px. */
  const drawSticker = (
    target: CanvasRenderingContext2D,
    sticker: BagSticker,
    scale: number,
    offsetY: number
  ) => {
    const bitmap = bitmaps[sticker.image];
    if (!bitmap) {
      return;
    }
    const cos = Math.cos(sticker.angle) * scale;
    const sin = Math.sin(sticker.angle) * scale;
    const width = sticker.halfWidth * 2;
    const height = sticker.halfHeight * 2;
    const unit = height / STICKER_BITMAP_HEIGHT;
    const pad = SHADOW_PAD * unit;
    const y = sticker.y + offsetY;
    // The shadow falls along the desk, whatever the sticker's turn.
    target.setTransform(
      cos,
      sin,
      -sin,
      cos,
      (sticker.x + STICKER_SHADOW.x * unit) * scale,
      (y + STICKER_SHADOW.y * unit) * scale
    );
    target.drawImage(
      bitmap.shadow,
      -width / 2 - pad,
      -height / 2 - pad,
      width + pad * 2,
      height + pad * 2
    );
    target.setTransform(cos, sin, -sin, cos, sticker.x * scale, y * scale);
    target.drawImage(bitmap.color, -width / 2, -height / 2, width, height);
  };

  /** The pile, bottom first: each sticker shades the ones under it. */
  const drawPile = (stickers: readonly BagSticker[]) => {
    const contents = context2d(contentsCanvas);
    contents.setTransform(1, 0, 0, 1, 0, 0);
    contents.clearRect(0, 0, contentsCanvas.width, contentsCanvas.height);
    for (const sticker of stickers) {
      drawSticker(contents, sticker, contentScale, 0);
    }
    upload(textures.contents, 1, contentsCanvas);
  };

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
      if (frame.pixelScale !== rasterScale) {
        rasterise(frame.pixelScale);
      }
      if (frame.stickersVersion !== drawnStickersVersion) {
        drawnStickersVersion = frame.stickersVersion;
        drawPile(frame.stickers);
      }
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
      const { light } = frame;
      gl.uniform1f(locations.pixel, frame.pixelScale);
      gl.uniform1f(locations.fill, frame.fill);
      gl.uniform3f(
        locations.finger,
        frame.finger.x,
        frame.finger.y,
        frame.finger.amount
      );
      gl.uniform1fv(locations.zipProfile, frame.zipProfile);
      gl.uniform1f(locations.zipOpen, Math.max(...frame.zipProfile));
      gl.uniform3f(locations.ambient, ...light.ambient);
      const { strip } = light;
      gl.uniform4f(
        locations.stripA,
        strip.a.x,
        strip.a.y,
        strip.a.z,
        strip.night
      );
      gl.uniform4f(
        locations.stripB,
        strip.b.x,
        strip.b.y,
        strip.b.z,
        strip.glow
      );
      gl.uniform1f(locations.rigScale, strip.scale);
      gl.uniform4f(locations.look, ...light.look);
      gl.uniform1f(locations.env, light.env);
      gl.uniform3f(locations.envTint, ...light.envTint);
      gl.uniform3f(locations.keyColor, ...light.keyColor);
      gl.uniform3f(
        locations.keyPosition,
        light.keyPosition.x,
        light.keyPosition.y,
        light.keyPosition.z
      );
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
            drawSticker(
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

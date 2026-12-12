import {
  BAG_BOTTOM_SEAL,
  BAG_HEIGHT,
  BAG_RADIUS,
  BAG_SIDE_SEAL,
  BAG_SLIT_DEPTH,
  BAG_TOP_SEAL,
  BAG_WIDTH,
  BAG_WINDOW,
  BAG_ZIP_BAND,
  BAG_ZIP_GAP,
  BAG_ZIP_Y,
  FILM_CELL,
  FILM_COLS,
  FILM_ROWS,
} from "@/lib/swag-bag";
import { compile, createTexture } from "./swag-bag-renderer-gl";
import type { BagFolds } from "./swag-bag-renderer-types";
import { SWAG_BAG_FRAGMENT, SWAG_BAG_VERTEX } from "./swag-bag-shader";

/** Builds the bag's program, quad, textures and static uniforms. */
export const createBagProgram = (
  gl: WebGL2RenderingContext,
  folds: BagFolds
) => {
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
  return { locations, program, quad, textures, units, vao };
};

export type BagProgram = ReturnType<typeof createBagProgram>;

import fragmentSource from "./trip-shader.glsl?raw";

const VERTEX_SOURCE = `#version 300 es
in vec2 position;
void main() {
  gl_Position = vec4(position, 0.0, 1.0);
}`;

/**
 * Transparent room around the photo in its texture, local px: the ice
 * reads coarse mip levels past the car's edge, where a clamped edge texel
 * would smear across the canvas.
 */
const TEXTURE_PAD = 24;

const padImage = (image: HTMLImageElement, width: number) => {
  const density = image.naturalWidth / width;
  const pad = Math.round(TEXTURE_PAD * density);
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth + pad * 2;
  canvas.height = image.naturalHeight + pad * 2;
  canvas.getContext("2d")?.drawImage(image, pad, pad);
  return { canvas, pad: pad / density };
};

const compile = (
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader => {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error("Could not create a shader");
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
};

/**
 * Poll parallel compilation rather than blocking the main thread for the
 * trip shader on the first hover.
 */
const whenLinked = (gl: WebGL2RenderingContext, program: WebGLProgram) =>
  new Promise<void>((resolve, reject) => {
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    const poll = () => {
      if (
        !parallel ||
        gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)
      ) {
        resolve();
      } else if (gl.isContextLost()) {
        reject(new Error("WebGL2 context lost"));
      } else {
        requestAnimationFrame(poll);
      }
    };
    poll();
  });

export const createTripGl = async (
  gl: WebGL2RenderingContext,
  image: HTMLImageElement,
  width: number
) => {
  const program = gl.createProgram();
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SOURCE);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  await whenLinked(gl, program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = [vertex, fragment]
      .map((shader) => gl.getShaderInfoLog(shader))
      .join("");
    throw new Error(
      `Trip shader failed to build: ${log}${gl.getProgramInfoLog(program)}`
    );
  }
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW
  );
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  // Premultiplied and mipmapped: the ice reads a coarse level for its edges.
  const padded = padImage(image, width);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    padded.canvas
  );
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR_MIPMAP_LINEAR
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return { buffer, pad: padded.pad, program, texture, vao };
};

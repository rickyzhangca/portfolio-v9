import steamSheetUrl from "@/assets/timecar/steam.webp";
import { STEAM_SHEET } from "@/lib/flux-charge";
import type { TripUniforms } from "./trip-uniforms";

/** Decode off the main thread into one premultiplied bitmap per frame row. */
const decodeSteamRows = async () => {
  const response = await fetch(steamSheetUrl);
  const sheet = await createImageBitmap(await response.blob(), {
    premultiplyAlpha: "premultiply",
  });
  const height = sheet.height / STEAM_SHEET.rows;
  const rows = await Promise.all(
    Array.from({ length: STEAM_SHEET.rows }, (_, row) =>
      createImageBitmap(sheet, 0, row * height, sheet.width, height, {
        premultiplyAlpha: "premultiply",
      })
    )
  );
  sheet.close();
  return rows;
};

const createSteamTexture = (
  gl: WebGL2RenderingContext,
  width: number,
  height: number
) => {
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.activeTexture(gl.TEXTURE0);
  return texture;
};

export const createTripSteam = (
  gl: WebGL2RenderingContext,
  locations: TripUniforms
) => {
  const { region } = STEAM_SHEET;
  gl.uniform4f(
    locations.steamRegion,
    region.left,
    region.top,
    region.width,
    region.height
  );
  gl.uniform4f(
    locations.steamGrid,
    STEAM_SHEET.cols,
    STEAM_SHEET.rows,
    STEAM_SHEET.frames,
    0
  );
  let destroyed = false;
  let texture: WebGLTexture | null = null;
  let rows: ImageBitmap[] = [];
  let requested = false;
  let wanted = false;
  let uploading = false;
  let frame = 0;
  const uploadRow = (row: number) => {
    frame = 0;
    const bitmap = rows[row];
    if (destroyed || !bitmap) {
      return;
    }
    if (!texture) {
      texture = createSteamTexture(
        gl,
        bitmap.width,
        bitmap.height * rows.length
      );
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      row * bitmap.height,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      bitmap
    );
    gl.activeTexture(gl.TEXTURE0);
    bitmap.close();
    if (row + 1 < rows.length) {
      frame = requestAnimationFrame(() => uploadRow(row + 1));
      return;
    }
    rows = [];
    gl.uniform4f(
      locations.steamGrid,
      STEAM_SHEET.cols,
      STEAM_SHEET.rows,
      STEAM_SHEET.frames,
      1
    );
  };
  const upload = () => {
    if (rows.length > 0 && wanted && !uploading) {
      uploading = true;
      frame = requestAnimationFrame(() => uploadRow(0));
    }
  };
  return {
    bind: () => {
      if (texture) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.activeTexture(gl.TEXTURE0);
      }
    },
    destroy: () => {
      destroyed = true;
      cancelAnimationFrame(frame);
      for (const row of rows) {
        row.close();
      }
      gl.deleteTexture(texture);
    },
    prepare: (shouldUpload: boolean) => {
      wanted ||= shouldUpload;
      if (requested) {
        upload();
        return;
      }
      requested = true;
      decodeSteamRows()
        .then((decoded) => {
          if (destroyed) {
            for (const row of decoded) {
              row.close();
            }
            return;
          }
          rows = decoded;
          upload();
        })
        // Without it the shader's own steam stands in.
        .catch(() => undefined);
    },
  };
};

/**
 * The Apple logo on the MacBook lid, drawn from a vector so it stays sharp
 * at any zoom (it used to be part of the lid bitmap, which blurred and
 * stair-stepped when focused). Path from Wikimedia Commons,
 * `File:Apple_logo_black.svg`.
 */
export const APPLE_LOGO_PATH =
  "M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57-155.5-127C46.7 790.7 0 663 0 541.8c0-194.4 126.4-297.5 250.8-297.5 66.1 0 121.2 43.4 162.7 43.4 39.5 0 101.1-46 176.3-46 28.5 0 130.9 2.6 198.3 99.2zm-234-181.5c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z";

export const APPLE_LOGO_VIEWBOX = { height: 1000, width: 814 } as const;

/** The logo is 4.6 cm tall on a 21.5 cm deep lid (13" MacBook Air). */
export const APPLE_LOGO_HEIGHT_RATIO = 4.6 / 21.5;

/** Where the logo's centre sits on the lid, as fractions of its size. */
export const APPLE_LOGO_CENTER = { x: 0.5, y: 0.4865 } as const;

export interface LogoRect {
  height: number;
  width: number;
  x: number;
  y: number;
}

/** The logo's box on a lid drawn at the given rectangle. */
export const getAppleLogoRect = (lid: LogoRect): LogoRect => {
  const height = lid.height * APPLE_LOGO_HEIGHT_RATIO;
  const width = (height * APPLE_LOGO_VIEWBOX.width) / APPLE_LOGO_VIEWBOX.height;
  return {
    height,
    width,
    x: lid.x + lid.width * APPLE_LOGO_CENTER.x - width / 2,
    y: lid.y + lid.height * APPLE_LOGO_CENTER.y - height / 2,
  };
};

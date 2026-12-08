/**
 * The phone's fun-project card: a plain list of links in place of SV-1.
 * Shared by the compact scene (for its footprint) and the card itself.
 */
export const FUN_LIST = {
  /** Heading row and the card's padding above and below the rows. */
  chrome: 68,
  row: 56,
} as const;

export const getFunProjectListHeight = (count: number) =>
  FUN_LIST.chrome + FUN_LIST.row * count;

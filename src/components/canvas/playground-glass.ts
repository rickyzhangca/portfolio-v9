import {
  GLOW,
  GLOW_SMALL,
  MORPH_GLOW,
  MORPH_GLOW_SMALL,
  QUICK,
} from "@/components/liquid-glass/engine";

/**
 * The playground is the kit's only morphing popover, and the kit has no
 * props for these, so they are set on its exported tuning objects, which
 * it reads on every frame. Its files stay as released.
 *
 * Opening: the default morph is in place by ~850ms, which read as slow, and
 * `quick` by 250ms, which read as abrupt. Played 1.8 × as fast it is in
 * place by ~470ms. Closing keeps `quick`'s 200ms.
 */
const OPEN_PACE = 1.8;

/**
 * A press lights the kit's glass, and so does a lens landing by itself.
 * The light brightens what is there (L becomes L^(1 / (1 + amount))), which
 * on dark glass is a glare: the popover opened in a blue-grey flash brighter
 * than the surface it settles into (with no flash at all it opens black),
 * and the scheme lens landed near white and dimmed for over a second. At
 * night every such light is 15% as strong: a faint lift.
 */
const NIGHT_FLASH = 0.15;

const LIGHTS = [GLOW, GLOW_SMALL, MORPH_GLOW, MORPH_GLOW_SMALL] as const;
const DAY_AMOUNTS = LIGHTS.map((light) => light.amount);

QUICK.morph.open = OPEN_PACE;

/** Sets the glass's press and landing light for the scheme the page is in. */
export const setGlassNight = (isNight: boolean) => {
  const scale = isNight ? NIGHT_FLASH : 1;
  for (const [index, light] of LIGHTS.entries()) {
    light.amount = (DAY_AMOUNTS[index] ?? light.amount) * scale;
  }
};

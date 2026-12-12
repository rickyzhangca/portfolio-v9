export const getDomBodyAnimate = (
  isLit: boolean,
  away: boolean,
  domElevated: boolean,
  pressed: boolean
) => {
  if (isLit || away) {
    return {
      opacity: 0,
      rotateX: 22,
      rotateY: 0,
      rotateZ: 0,
      scale: 1,
      x: 0,
      y: 0,
    };
  }
  if (domElevated) {
    return {
      opacity: 1,
      rotateX: -6,
      rotateY: pressed ? -19 : -22,
      rotateZ: -4,
      scale: 1.07,
      x: pressed ? 5 : 10,
      y: pressed ? -22 : -26,
    };
  }
  if (pressed) {
    return {
      opacity: 1,
      rotateX: -2,
      rotateY: -5,
      rotateZ: 0.5,
      scale: 0.99,
      x: -4,
      y: -2,
    };
  }
  return {
    opacity: 1,
    rotateX: 22,
    rotateY: 0,
    rotateZ: 0,
    scale: 1,
    x: 0,
    y: 0,
  };
};

export const getDomShadowAnimate = (
  isLit: boolean,
  away: boolean,
  domElevated: boolean,
  pressed: boolean
) => {
  if (isLit || away) {
    return { opacity: 0, scale: 1, x: 0, y: 0 };
  }
  if (domElevated) {
    return { opacity: 0.13, scale: 1.03, x: -6, y: 20 };
  }
  if (pressed) {
    return { opacity: 0.21, scale: 0.99, x: 0, y: 6 };
  }
  return { opacity: 0.19, scale: 1, x: 0, y: 9 };
};

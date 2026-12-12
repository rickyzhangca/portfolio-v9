export {
  MAX_RECEIVER_PROXIES,
  PROXY_FLOATS,
  RECEIVER_PROXIES_FLOATS,
  LAMP_CAUSTIC_ATTRIBUTE,
  DEFAULT_GLASS_CAUSTIC,
  parseCausticColor,
  EMPTY_RECEIVER_SHADOWS,
} from "./desk-proxies-types";
export type {
  DeskCasterKind,
  DeskCasterState,
  DeskProxy,
  LocalShadowProxy,
  ReceiverShadowQuery,
} from "./desk-proxies-types";
export {
  setLiveCasterHeight,
  getLiveCasterHeight,
  registerDeskCaster,
  getRegisteredDeskCasters,
  setDeskShadowPlaneReady,
  isDeskShadowPlaneReady,
  setDeskProxies,
  followDeskProxiesCamera,
  getDeskProxies,
} from "./desk-proxies-state";
export type { DeskProxiesCamera } from "./desk-proxies-state";
export { packReceiverProxies } from "./desk-proxies-pack";
export { readItemZIndex } from "./desk-proxies-order";
export { queryReceiverProxies } from "./desk-proxies-receivers";

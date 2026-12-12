import {
  funProjectsItem,
  macbookItem,
  streetmapItem,
  swagItem,
  timecarItem,
} from "./data/single-items-desk";
import { createHomeItems } from "./home-items";

export const initialItems = createHomeItems([
  macbookItem,
  streetmapItem,
  timecarItem,
  funProjectsItem,
  swagItem,
]);

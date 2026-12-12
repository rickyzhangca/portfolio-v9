import wealthsimpleLogo from "@/assets/logos/wealthsimple.svg?no-inline";
import appRedesign from "@/assets/wealthsimple/app-redesign.webp";
import barCharts from "@/assets/wealthsimple/bar-charts.webp";
import darkMode from "@/assets/wealthsimple/dark-mode.webp";
import dataViz from "@/assets/wealthsimple/data-viz.webp";
import homeGradients from "@/assets/wealthsimple/home-gradients.webp";
import nativeSheet from "@/assets/wealthsimple/native-sheet.webp";
import newProfileLayout from "@/assets/wealthsimple/new-profile-layout.webp";
import snackbar from "@/assets/wealthsimple/snackbar.webp";
import stackedBarCharts from "@/assets/wealthsimple/stacked-bar-charts.webp";
import swipeable from "@/assets/wealthsimple/swipeable.webp";
import ticker from "@/assets/wealthsimple/ticker.webp";
import webChart from "@/assets/wealthsimple/web-chart.webp";
import widget from "@/assets/wealthsimple/widget.webp";
import wsSans from "@/assets/wealthsimple/ws-sans.webp";
import type { CanvasStackItem } from "@/types/canvas";
import { BOARDS, GAP_X, GAP_Y, START_X, START_Y } from "./companies-layout";

export const wealthsimpleStack: CanvasStackItem = {
  id: "wealthsimple-stack",
  kind: "stack",
  position: { x: START_X + GAP_X, y: START_Y + GAP_Y },
  zIndex: 2,
  cover: {
    id: "wealthsimple-cover",
    kind: "cover",
    size: { width: 240, height: 340 },
    content: {
      board: BOARDS.wealthsimple,
      company: "Wealthsimple",
      title: "Design Engineer, DS",
      logo: wealthsimpleLogo,
    },
  },
  stack: [
    {
      id: "wealthsimple-app-redesign",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "App redesign",
        image: appRedesign,
      },
    },
    {
      id: "wealthsimple-stacked-bar-charts",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Stacked bar charts",
        image: barCharts,
      },
    },
    {
      id: "wealthsimple-bar-charts",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Bar charts",
        image: stackedBarCharts,
      },
    },
    {
      id: "wealthsimple-ws-sans",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Wealthsimple Sans rollout",
        image: wsSans,
      },
    },
    {
      id: "wealthsimple-native-sheets",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Native sheets",
        image: nativeSheet,
      },
    },
    {
      id: "wealthsimple-ticker",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Web rolling ticker",
        image: ticker,
      },
    },
    {
      id: "wealthsimple-data-viz",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Data viz colors",
        image: dataViz,
      },
    },
    {
      id: "wealthsimple-widget",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Redesigned securities widget",
        image: widget,
      },
    },
    {
      id: "wealthsimple-web-chart",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Web chart segments + animations",
        image: webChart,
      },
    },
    {
      id: "wealthsimple-home-gradients",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Home gradients",
        image: homeGradients,
      },
    },
    {
      id: "wealthsimple-new-profile-layout",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "New profile layout",
        image: newProfileLayout,
      },
    },
    {
      id: "wealthsimple-web-dark-mode",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Web dark mode",
        image: darkMode,
      },
    },
    {
      id: "wealthsimple-swipeable",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Swipeable components",
        image: swipeable,
      },
    },
    {
      id: "wealthsimple-web-snackbar",
      kind: "project",
      size: { width: 350 },
      content: {
        title: "Web snackbar",
        image: snackbar,
      },
    },
  ],
};

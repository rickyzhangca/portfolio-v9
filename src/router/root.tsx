import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
  useNavigate,
  useRouteError,
} from "react-router";
import alloFontUrl from "@/assets/fonts/allo/allo-latin-variable.woff2?url";
import { CanvasSessionContext, getOpenItem } from "@/context/canvas-session";
import { SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site";
import "../index.css";
import {
  CSS_LAYER_ORDER,
  NOCTURNE_FIRST_PAINT,
  NOCTURNE_FIRST_PAINT_STYLE,
} from "./root-first-paint";
import { RootCanvas } from "./root-canvas";
import { useRootArticles } from "./root-articles";
import { useRootLoader } from "./root-loader";
import { PortfolioLoading } from "./root-loading";
import { useRootMossWorld } from "./root-moss";
import { RootOverlays } from "./root-overlays";
import { useRootSession } from "./root-session";
import { useRootTimeMachine } from "./root-time-machine";

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <html
      lang={pathname.startsWith("/writing/cn/") ? "zh-CN" : "en"}
      suppressHydrationWarning
    >
      <head>
        <meta charSet="utf-8" />
        <meta content="width=device-width, initial-scale=1" name="viewport" />
        <link href="/fav.svg" rel="icon" type="image/svg+xml" />
        <link href="/apple-touch-icon.png" rel="apple-touch-icon" />
        {/* Cascade layers rank in the order they are first named. Liquid
            Glass's stylesheet names `components` and React hoists it above
            index.css, which put Tailwind's base reset over every component
            class (`.article-prose` lost its margins and headings). Hoisted
            first, this keeps Tailwind's order. */}
        {/* biome-ignore lint/suspicious/noUnknownAttribute: React 19 hoists and orders `<style precedence>` */}
        <style href="css-layer-order" precedence="css-layer-order">
          {CSS_LAYER_ORDER}
        </style>
        <style>{NOCTURNE_FIRST_PAINT_STYLE}</style>
        <script>{NOCTURNE_FIRST_PAINT}</script>
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
        <script
          data-domains="rickyzhang.me"
          data-website-id="25b8f93a-5e0e-4742-bf49-acd6f31a9dcc"
          defer
          src="https://portfolio-umami.haoyuzhangca2973.workers.dev/script.js"
        />
      </body>
    </html>
  );
}

// A stylesheet link lets the browser fetch fonts in parallel with the app CSS;
// a CSS @import would wait for that CSS to download first. The page's own
// font, Allo, is self-hosted (`index.css`); its upright face is preloaded so
// it does not wait for the stylesheet that names it.
const FONT_STYLESHEET =
  "https://fonts.googleapis.com/css2?family=Playpen+Sans&display=swap";

export function links() {
  return [
    { href: "https://fonts.googleapis.com", rel: "preconnect" },
    {
      crossOrigin: "anonymous" as const,
      href: "https://fonts.gstatic.com",
      rel: "preconnect",
    },
    {
      as: "font",
      crossOrigin: "anonymous" as const,
      href: alloFontUrl,
      rel: "preload",
      type: "font/woff2",
    },
    { href: FONT_STYLESHEET, rel: "stylesheet" },
  ];
}

// Fallback for routes without their own meta, such as the SPA shell.
export function meta() {
  return [
    { title: SITE_TITLE },
    { content: SITE_DESCRIPTION, name: "description" },
  ];
}

export default function Root() {
  const location = useLocation();
  const navigate = useNavigate();
  const [hasCanvas, setHasCanvas] = useState<boolean>(false);
  const canvasWindowRef = useRef<HTMLDivElement>(null);
  const openItemId =
    location.pathname === "/" ? getOpenItem(location.state) : null;
  const {
    articleLocales,
    articleOpen,
    handleItemOpened,
    openArticle,
    restoreArticleFocus,
    source,
    suppressArticleFocusRing,
  } = useRootArticles(location, navigate, hasCanvas);

  useEffect(() => {
    if (location.pathname === "/") {
      setHasCanvas(true);
    }
  }, [location.pathname]);
  // The placeholder stays until the canvas starts its entrance, then fades.
  const { handleCanvasEntrance, loader } = useRootLoader();

  const {
    TimeMachine,
    handleTimeMachineApproaching,
    handleTimeMachineClosed,
    handleTimeMachineLanding,
    isTimeMachineLanding,
    isTimeMachineOpen,
    isTimeMachineReturning,
    openTimeMachine,
  } = useRootTimeMachine();
  const {
    MossWorld,
    handleMossAscentComplete,
    handleMossDescentStart,
    handleMossRequestClose,
    mossWorldState,
    openMossWorld,
  } = useRootMossWorld();

  const showCanvas = location.pathname === "/" || articleOpen;
  const showTimeMachine =
    isTimeMachineOpen && TimeMachine !== null && location.pathname === "/";
  const showMossWorld =
    mossWorldState !== null && MossWorld !== null && location.pathname === "/";
  const mossCoversDesk = showMossWorld && mossWorldState?.phase === "open";
  const session = useRootSession({
    articleLocales,
    articleOpen,
    handleCanvasEntrance,
    handleItemOpened,
    hasCanvas,
    isTimeMachineLanding,
    isTimeMachineReturning,
    mossHidesControls: showMossWorld,
    mossPhase: mossWorldState?.phase,
    openArticle,
    openItemId,
    openMossWorld,
    openTimeMachine,
    restoreArticleFocus,
    showCanvas,
    showMossWorld,
    showTimeMachine,
    source,
    suppressArticleFocusRing,
  });

  return (
    <CanvasSessionContext.Provider value={session}>
      {/* One element from the first paint until the canvas takes over, so
          the spinner's delay counts from the first paint and never restarts.
          It sits behind the canvas, which stays transparent until its cards
          rise over it; an error screen in the canvas covers it. */}
      {location.pathname === "/" && loader !== "gone" ? (
        <PortfolioLoading leaving={loader === "leaving"} />
      ) : null}
      {hasCanvas ? (
        <RootCanvas
          articleOpen={articleOpen}
          canvasWindowRef={canvasWindowRef}
          mossCoversDesk={mossCoversDesk}
          showCanvas={showCanvas}
          showMossWorld={showMossWorld}
          showTimeMachine={showTimeMachine}
        />
      ) : null}
      <RootOverlays
        canvasWindowRef={canvasWindowRef}
        mossCoversDesk={mossCoversDesk}
        mossHandlers={{
          onAscentComplete: handleMossAscentComplete,
          onDescentStart: handleMossDescentStart,
          onRequestClose: handleMossRequestClose,
        }}
        MossWorld={MossWorld}
        mossWorldState={mossWorldState}
        showMossWorld={showMossWorld}
        showTimeMachine={showTimeMachine}
        TimeMachine={TimeMachine}
        timeMachineHandlers={{
          onApproaching: handleTimeMachineApproaching,
          onClosed: handleTimeMachineClosed,
          onLanding: handleTimeMachineLanding,
        }}
      />
      <Outlet />
    </CanvasSessionContext.Provider>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-3xl font-medium">
        {notFound ? "Article not found" : "This page couldn’t load"}
      </h1>
      <p className="text-foreground2">
        {notFound
          ? "Return to the portfolio to find an article in the Thoughts folder."
          : "Return to the portfolio or reload to retry."}
      </p>
      <a className="bg-foreground1 rounded-full px-5 py-3 text-white" href="/">
        Return to portfolio
      </a>
    </main>
  );
}

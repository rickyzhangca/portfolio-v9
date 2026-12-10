import {
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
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
import {
  loadMossSweep,
  loadMossWorld,
} from "@/components/moss-world/load-moss-world";
import { loadTimeMachine } from "@/components/time-machine/load-time-machine";
import {
  CanvasSessionContext,
  getArticleSource,
  getOpenItem,
} from "@/context/canvas-session";
import {
  articles,
  getArticle,
  getArticleLocale,
  getArticlePath,
  isArticleLocale,
} from "@/lib/articles/catalogue";
import { COMPACT_VIEWPORT_MAX_WIDTH_PX } from "@/lib/canvas-layout";
import {
  COLOR_SCHEME_STORAGE_KEY,
  DARK_SCHEME_QUERY,
  NOCTURNE_START_ATTRIBUTE,
} from "@/lib/color-scheme";
import { PROFILE_LINKS, SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site";
import type { ArticleLocale, ArticleSource } from "@/types/article";
import "../index.css";

const ARTICLE_PATH = /^\/writing\/(en|cn)\/[^/]+\/?$/u;
// Phosphor's SpinnerIcon (regular weight), inlined: the icon component would
// bring all six weights into every route's first load.
const SPINNER_PATH =
  "M136,32V64a8,8,0,0,1-16,0V32a8,8,0,0,1,16,0Zm37.25,58.75a8,8,0,0,0,5.66-2.35l22.63-22.62a8,8,0,0,0-11.32-11.32L167.6,77.09a8,8,0,0,0,5.65,13.66ZM224,120H192a8,8,0,0,0,0,16h32a8,8,0,0,0,0-16Zm-45.09,47.6a8,8,0,0,0-11.31,11.31l22.62,22.63a8,8,0,0,0,11.32-11.32ZM128,184a8,8,0,0,0-8,8v32a8,8,0,0,0,16,0V192A8,8,0,0,0,128,184ZM77.09,167.6,54.46,190.22a8,8,0,0,0,11.32,11.32L88.4,178.91A8,8,0,0,0,77.09,167.6ZM72,128a8,8,0,0,0-8-8H32a8,8,0,0,0,0,16H64A8,8,0,0,0,72,128ZM65.78,54.46A8,8,0,0,0,54.46,65.78L77.09,88.4A8,8,0,0,0,88.4,77.09Z";
/** Matches the placeholder's fade-out transition. */
const LOADER_EXIT_MS = 300;

const CanvasApp = lazy(() =>
  import("../app").then((module) => ({ default: module.App }))
);

type TimeMachineComponent = Awaited<
  ReturnType<typeof loadTimeMachine>
>["TimeMachine"];
type MossWorldComponent = Awaited<
  ReturnType<typeof loadMossWorld>
>["MossWorld"];
type MossSweepHandle = ReturnType<
  Awaited<ReturnType<typeof loadMossSweep>>["playMossSweep"]
>;

const CSS_LAYER_ORDER = "@layer theme, base, components, utilities;";

// The desk is client-only. Paint its night colours before downloading or
// hydrating the app; the real lamp takes over when its adapter is ready.
const NOCTURNE_FIRST_PAINT = `(() => {
  const path = location.pathname.replace(/\\/$/, "");
  if ((path !== "" && path !== "/toronto") ||
      innerWidth < ${COMPACT_VIEWPORT_MAX_WIDTH_PX} || !("gpu" in navigator)) return;
  let scheme;
  try {
    scheme = JSON.parse(localStorage.getItem(${JSON.stringify(COLOR_SCHEME_STORAGE_KEY)}));
  } catch {
    // Invalid or blocked storage: use the system preference.
  }
  const dark = scheme === "dark" ||
    (scheme !== "light" && matchMedia(${JSON.stringify(DARK_SCHEME_QUERY)}).matches);
  if (dark || new URLSearchParams(location.search).get("lighting") === "nocturne") {
    document.documentElement.setAttribute(${JSON.stringify(NOCTURNE_START_ATTRIBUTE)}, "");
  }
})();`;

// A lit surface can subscribe before the room mounts and writes its mode.
// Keep the first-paint values above those provisional inline lamp values.
const NOCTURNE_FIRST_PAINT_STYLE = `:root[${NOCTURNE_START_ATTRIBUTE}] {
  background-color: var(--background1, #080a0e);
  color-scheme: dark;
  --night: 1 !important;
  --night-surface: 1 !important;
  --night-ink: 1 !important;
}`;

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
// a CSS @import would wait for that CSS to download first.
const FONT_STYLESHEET =
  "https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,400..700;1,14..32,400..700&family=Playpen+Sans&display=swap";

export function links() {
  return [
    { href: "https://fonts.googleapis.com", rel: "preconnect" },
    {
      crossOrigin: "anonymous" as const,
      href: "https://fonts.gstatic.com",
      rel: "preconnect",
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
  // The placeholder stays until the canvas starts its entrance, then fades.
  const [loader, setLoader] = useState<"shown" | "leaving" | "gone">("shown");
  const [articleLocales, setArticleLocales] = useState<
    ReadonlyMap<string, ArticleLocale>
  >(() => new Map());
  const triggerRef = useRef<HTMLElement | null>(null);
  const [isTimeMachineOpen, setTimeMachineOpen] = useState(false);
  const [isTimeMachineReturning, setTimeMachineReturning] = useState(false);
  // Closing, the camera is nearly home: the toolbar can fade back in.
  const [isTimeMachineLanding, setTimeMachineLanding] = useState(false);
  // Held in state rather than React.lazy, which suspends once even for a
  // loaded chunk and held the first frame back by Suspense's ~300ms throttle.
  const [TimeMachine, setTimeMachine] = useState<TimeMachineComponent | null>(
    null
  );
  const [mossWorldState, setMossWorldState] = useState<{
    initialIndex: number;
    phase: "entering" | "open" | "exiting";
  } | null>(null);
  const [MossWorld, setMossWorld] = useState<MossWorldComponent | null>(null);
  const canvasWindowRef = useRef<HTMLDivElement>(null);
  const mossOverlayRef = useRef<HTMLDivElement>(null);
  const timeMachineTriggerRef = useRef<HTMLElement | null>(null);
  const mossTriggerRef = useRef<HTMLElement | null>(null);
  const mossSweepRef = useRef<MossSweepHandle | null>(null);
  const mossPendingLaunchRef = useRef<
    ((firstBitmap: ImageBitmap | null) => void) | null
  >(null);
  const mossOpeningRef = useRef<boolean>(false);
  const mossOwnedBitmapsRef = useRef<ImageBitmap[]>([]);
  const escapeFocusTriggerRef = useRef<HTMLElement | null>(null);
  const source = useMemo(
    () => getArticleSource(location.state),
    [location.state]
  );
  const openItemId =
    location.pathname === "/" ? getOpenItem(location.state) : null;
  const isArticlePath = ARTICLE_PATH.test(location.pathname);
  const articleOpen = hasCanvas && isArticlePath && source !== null;

  useLayoutEffect(() => {
    if (!articleOpen) {
      return;
    }
    const [, locale, slug] = location.pathname.split("/").slice(1);
    if (
      !(
        slug &&
        isArticleLocale(locale) &&
        getArticle(slug)?.translations[locale]
      )
    ) {
      return;
    }
    setArticleLocales((current) => {
      if (current.get(slug) === locale) {
        return current;
      }
      const next = new Map(current);
      next.set(slug, locale);
      return next;
    });
  }, [articleOpen, location.pathname]);

  useEffect(() => {
    if (location.pathname === "/") {
      setHasCanvas(true);
    }
  }, [location.pathname]);

  const handleCanvasEntrance = useCallback(() => {
    setLoader((current) => (current === "shown" ? "leaving" : current));
  }, []);

  useEffect(() => {
    if (loader !== "leaving") {
      return;
    }
    const timer = setTimeout(() => setLoader("gone"), LOADER_EXIT_MS);
    return () => clearTimeout(timer);
  }, [loader]);

  const suppressArticleFocusRing = useCallback(() => {
    const trigger = triggerRef.current;
    escapeFocusTriggerRef.current = trigger;
    if (trigger) {
      trigger.dataset.suppressFocusRing = "";
    }
  }, []);

  const restoreArticleFocus = useCallback(() => {
    const trigger = triggerRef.current;
    const suppressRing = escapeFocusTriggerRef.current === trigger;
    escapeFocusTriggerRef.current = null;
    if (!trigger?.isConnected) {
      return;
    }
    if (suppressRing) {
      trigger.dataset.suppressFocusRing = "";
      trigger.focus({ focusVisible: false, preventScroll: true });
      return;
    }
    trigger.focus({ preventScroll: true });
  }, []);

  const openArticle = useCallback(
    (slug: string, articleSource: ArticleSource, trigger: HTMLElement) => {
      triggerRef.current = trigger;
      escapeFocusTriggerRef.current = null;
      navigate(getArticlePath(slug, articleLocales.get(slug)), {
        state: { articleSource },
      });
    },
    [navigate, articleLocales]
  );

  const handleItemOpened = useCallback(() => {
    navigate("/", { replace: true, state: null });
  }, [navigate]);

  const openTimeMachine = useCallback((trigger: HTMLElement) => {
    loadTimeMachine()
      .then((module) => {
        timeMachineTriggerRef.current = trigger;
        setTimeMachine(() => module.TimeMachine);
        setTimeMachineReturning(false);
        setTimeMachineLanding(false);
        setTimeMachineOpen(true);
      })
      .catch(() => {
        // The chunk could not load: the canvas stays as it is.
      });
  }, []);

  const handleTimeMachineClosed = useCallback(
    () => setTimeMachineOpen(false),
    []
  );
  const handleTimeMachineApproaching = useCallback(
    () => setTimeMachineReturning(true),
    []
  );
  const handleTimeMachineLanding = useCallback(
    () => setTimeMachineLanding(true),
    []
  );

  const releaseMossBitmaps = useCallback(() => {
    for (const bitmap of mossOwnedBitmapsRef.current) {
      bitmap.close();
    }
    mossOwnedBitmapsRef.current = [];
  }, []);

  const openMossWorld = useCallback(
    (
      projectIndex: number,
      origin: { x: number; y: number },
      keycapRect: DOMRect | null,
      trigger: HTMLElement
    ) => {
      if (mossOpeningRef.current) {
        return;
      }
      mossOpeningRef.current = true;
      Promise.all([loadMossWorld(), loadMossSweep()])
        .then(([worldModule, sweepModule]) => {
          mossOpeningRef.current = false;
          mossTriggerRef.current = trigger;
          mossSweepRef.current?.cancel();
          mossPendingLaunchRef.current = null;
          releaseMossBitmaps();
          flushSync(() => {
            setMossWorld(() => worldModule.MossWorld);
            setMossWorldState({
              initialIndex: projectIndex,
              phase: "entering",
            });
          });
          const overlay = mossOverlayRef.current;
          if (overlay) {
            overlay.style.clipPath = "circle(0px at 0px 0px)";
          }
          let started = false;
          const launchSweep = (firstBitmap: ImageBitmap | null) => {
            if (started) {
              return;
            }
            started = true;
            window.clearTimeout(fallbackTimer);
            mossPendingLaunchRef.current = null;
            if (firstBitmap) {
              mossOwnedBitmapsRef.current.push(firstBitmap);
            }
            mossSweepRef.current = sweepModule.playMossSweep({
              afterScreen: firstBitmap,
              beforeScreen: null,
              direction: "enter",
              maskElement: overlay,
              maskMode: "inside",
              onDone: () => {
                mossSweepRef.current = null;
                releaseMossBitmaps();
              },
              onRevealLive: () => {
                setMossWorldState((prev) =>
                  prev && prev.phase === "entering"
                    ? { ...prev, phase: "open" }
                    : prev
                );
              },
              origin,
              sourceSize: keycapRect
                ? { height: keycapRect.height, width: keycapRect.width }
                : undefined,
            });
          };
          mossPendingLaunchRef.current = launchSweep;
          const fallbackTimer = window.setTimeout(() => launchSweep(null), 95);
        })
        .catch(() => {
          mossOpeningRef.current = false;
        });
    },
    [releaseMossBitmaps]
  );

  const handleMossFirstFrame = useCallback((bitmap: ImageBitmap) => {
    const pendingLaunch = mossPendingLaunchRef.current;
    if (pendingLaunch) {
      pendingLaunch(bitmap);
      return;
    }
    const sweep = mossSweepRef.current;
    if (!sweep) {
      bitmap.close();
      return;
    }
    mossOwnedBitmapsRef.current.push(bitmap);
    sweep.updateAfterScreen(bitmap);
  }, []);

  const handleMossRequestClose = useCallback(
    (beforeScreen: TexImageSource | null, origin: { x: number; y: number }) => {
      mossSweepRef.current?.cancel();
      mossSweepRef.current = null;
      releaseMossBitmaps();
      if (
        typeof ImageBitmap !== "undefined" &&
        beforeScreen instanceof ImageBitmap
      ) {
        mossOwnedBitmapsRef.current.push(beforeScreen);
      }
      loadMossSweep()
        .then((sweepModule) => {
          if (!beforeScreen) {
            setMossWorldState(null);
            releaseMossBitmaps();
            return;
          }
          // Unhide the real WebGPU desk underneath MossWorld while keeping
          // MossWorld fully visible (`clipPath = ""`) until the exit hole opens.
          flushSync(() => {
            setMossWorldState((prev) =>
              prev ? { ...prev, phase: "exiting" } : null
            );
          });
          const overlay = mossOverlayRef.current;
          if (overlay) {
            overlay.style.clipPath = "";
          }
          mossSweepRef.current = sweepModule.playMossSweep({
            afterScreen: null,
            beforeScreen,
            direction: "exit",
            maskElement: overlay,
            maskMode: "outside",
            onDone: () => {
              mossSweepRef.current = null;
              setMossWorldState(null);
              releaseMossBitmaps();
            },
            onRevealLive: () => {
              setMossWorldState(null);
            },
            origin,
            sourceSize: { height: 44, width: 44 },
          });
        })
        .catch(() => {
          setMossWorldState(null);
          releaseMossBitmaps();
        });
    },
    [releaseMossBitmaps]
  );

  // Clean up any active sweep or owned bitmaps on unmount.
  useEffect(
    () => () => {
      mossSweepRef.current?.cancel();
      mossSweepRef.current = null;
      releaseMossBitmaps();
    },
    [releaseMossBitmaps]
  );

  // Back on the canvas, focus returns to the button that opened it, which
  // could not take focus while the canvas was inert.
  useEffect(() => {
    if (isTimeMachineOpen) {
      return;
    }
    const trigger = timeMachineTriggerRef.current;
    timeMachineTriggerRef.current = null;
    if (trigger?.isConnected) {
      trigger.focus({ preventScroll: true });
    }
  }, [isTimeMachineOpen]);

  useEffect(() => {
    if (mossWorldState !== null) {
      return;
    }
    const trigger = mossTriggerRef.current;
    mossTriggerRef.current = null;
    if (trigger?.isConnected) {
      trigger.focus({ preventScroll: true });
    }
  }, [mossWorldState]);

  const showCanvas = location.pathname === "/" || articleOpen;
  const showTimeMachine =
    isTimeMachineOpen && TimeMachine !== null && location.pathname === "/";
  const showMossWorld =
    mossWorldState !== null && MossWorld !== null && location.pathname === "/";
  const mossCoversDesk = showMossWorld && mossWorldState?.phase === "open";
  const mossHidesControls =
    showMossWorld && mossWorldState?.phase !== "exiting";
  const session = useMemo(
    () => ({
      articleLocales,
      articleOpen,
      articleSource: source,
      // The time machine and Moss World cover the canvas so it cannot be used.
      canvasVisible: showCanvas && !showTimeMachine && !showMossWorld,
      hasCanvas,
      mossWorldOpen: mossHidesControls,
      onCanvasEntrance: handleCanvasEntrance,
      onItemOpened: handleItemOpened,
      openArticle,
      openItemId,
      openMossWorld,
      openTimeMachine,
      restoreArticleFocus,
      suppressArticleFocusRing,
      timeMachineOpen: showTimeMachine && !isTimeMachineLanding,
      timeMachineReturning: isTimeMachineReturning,
    }),
    [
      articleLocales,
      hasCanvas,
      handleCanvasEntrance,
      handleItemOpened,
      openItemId,
      articleOpen,
      source,
      openArticle,
      openMossWorld,
      openTimeMachine,
      showCanvas,
      showMossWorld,
      mossHidesControls,
      showTimeMachine,
      isTimeMachineLanding,
      isTimeMachineReturning,
      restoreArticleFocus,
      suppressArticleFocusRing,
    ]
  );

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
        <div
          aria-hidden={
            !showCanvas || articleOpen || showTimeMachine || mossCoversDesk
          }
          className={showCanvas && !mossCoversDesk ? "fixed inset-0" : "hidden"}
          inert={!showCanvas || articleOpen || showTimeMachine || showMossWorld}
          ref={canvasWindowRef}
        >
          <Suspense fallback={null}>
            <CanvasApp />
          </Suspense>
        </div>
      ) : null}
      {showTimeMachine && TimeMachine ? (
        <TimeMachine
          canvasWindow={canvasWindowRef}
          onApproaching={handleTimeMachineApproaching}
          onClosed={handleTimeMachineClosed}
          onLanding={handleTimeMachineLanding}
        />
      ) : null}
      {showMossWorld && MossWorld !== null && mossWorldState !== null ? (
        <div
          className="fixed inset-0 z-50"
          inert={mossWorldState.phase === "exiting"}
          ref={mossOverlayRef}
        >
          <MossWorld
            deskHidden={mossCoversDesk}
            initialIndex={mossWorldState.initialIndex}
            onFirstFrame={handleMossFirstFrame}
            onRequestClose={handleMossRequestClose}
          />
        </div>
      ) : null}
      <Outlet />
    </CanvasSessionContext.Provider>
  );
}

// The canvas is client-only, so this placeholder is all that prerendered HTML
// holds for the home page. Its links let crawlers and readers without
// JavaScript reach the writing and profiles; they surface on keyboard focus.
function PortfolioLoading({ leaving }: { leaving: boolean }) {
  return (
    <main
      aria-busy={!leaving}
      aria-hidden={leaving || undefined}
      className={`text-foreground2 fixed inset-0 flex flex-col items-center justify-center gap-6 transition-[opacity,transform] duration-300 ease-out ${
        leaving ? "scale-95 opacity-0" : ""
      }`}
    >
      {/* Nothing shows on a normal load; a slow one gets a spinner after
          three seconds (`.portfolio-spinner` in index.css). */}
      <svg
        aria-hidden="true"
        className="portfolio-spinner"
        fill="currentColor"
        height={24}
        viewBox="0 0 256 256"
        width={24}
      >
        <path d={SPINNER_PATH} />
      </svg>
      <p className="sr-only">Opening Ricky’s portfolio…</p>
      <nav
        aria-label="Site index"
        className="sr-only focus-within:not-sr-only focus-within:text-sm"
      >
        <ul className="flex flex-col items-center gap-2">
          {articles.map((article) => {
            const locale = getArticleLocale(article);
            return (
              <li key={article.slug}>
                <a
                  className="underline underline-offset-4"
                  href={getArticlePath(article.slug, locale)}
                >
                  {article.translations[locale]?.title}
                </a>
              </li>
            );
          })}
          <li>
            <a
              className="underline underline-offset-4"
              href="/RickyZhang_Resume.pdf"
            >
              Resume
            </a>
          </li>
          <li>
            <a
              className="underline underline-offset-4"
              href={PROFILE_LINKS.github}
            >
              GitHub
            </a>
          </li>
          <li>
            <a
              className="underline underline-offset-4"
              href={PROFILE_LINKS.linkedin}
            >
              LinkedIn
            </a>
          </li>
        </ul>
      </nav>
    </main>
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

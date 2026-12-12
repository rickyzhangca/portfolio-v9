import { render } from "@testing-library/react";
import { LayoutGroup } from "framer-motion";
import { type MouseEvent, useCallback, useState } from "react";
import {
  createMemoryRouter,
  RouterProvider,
  useLoaderData,
} from "react-router";
import { ArticleCard } from "@/cards/article/article-card";
import { ArticleModal } from "@/components/articles/article-modal";
import { useCanvasSession } from "@/context/canvas-session";
import ArticleRoute, { loader as articleLoader } from "./article";
import HomeRoute from "./home";
import NotFound from "./not-found";
import Root, { ErrorBoundary } from "./root";
import TorontoRoute from "./toronto";

export function TestCanvas() {
  const [count, setCount] = useState(0);
  const session = useCanvasSession();
  const increment = useCallback(() => setCount((value) => value + 1), []);
  const open = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      session.openArticle?.(
        "ephemeral-design",
        { cardId: "article-ephemeral-design", itemId: "writing-stack" },
        event.currentTarget
      );
    },
    [session]
  );
  return (
    <LayoutGroup>
      <div data-testid="canvas">
        <p>Count {count}</p>
        <p>Opening {session.openItemId ?? "nothing"}</p>
        <button onClick={session.onItemOpened} type="button">
          Opened
        </button>
        <ArticleCard content={{ slug: "ephemeral-design" }} />
        <button onClick={increment} type="button">
          Increment
        </button>
        <button id="article-trigger" onClick={open} type="button">
          Open essay
        </button>
      </div>
      <ArticleModal />
    </LayoutGroup>
  );
}

function TestArticleRoute() {
  const data = useLoaderData<typeof articleLoader>();
  return <ArticleRoute loaderData={data} />;
}

export function metaArgs(pathname: string) {
  return {
    data: undefined,
    error: undefined,
    loaderData: undefined,
    location: { hash: "", key: "default", pathname, search: "", state: null },
    matches: [],
    params: {},
  };
}

export function setup(path: string, history = [path]) {
  const router = createMemoryRouter(
    [
      {
        Component: Root,
        children: [
          { Component: HomeRoute, index: true },
          {
            Component: TestArticleRoute,
            loader: articleLoader,
            path: "writing/:locale/:slug",
          },
          { Component: TorontoRoute, path: "toronto" },
          { Component: NotFound, path: "*" },
        ],
        ErrorBoundary,
        hydrateFallbackElement: <p>Loading route</p>,
        path: "/",
      },
    ],
    { initialEntries: history, initialIndex: history.length - 1 }
  );
  render(<RouterProvider router={router} />);
  return router;
}

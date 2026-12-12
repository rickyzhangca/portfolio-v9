import { Canvas } from "@/components/canvas/canvas";
import { ReaderPaperLayout } from "@/components/documents/reader-paper-layout";
import { ErrorBoundary } from "@/components/error-boundary";
import type { CanvasLayout } from "@/lib/canvas-layout";
import type { CanvasItem } from "@/types/canvas";

interface AppProps {
  initialItems: CanvasItem[];
  layout: CanvasLayout;
}

export const App = ({ initialItems, layout }: AppProps) => (
  <ErrorBoundary>
    <ReaderPaperLayout>
      <Canvas initialItems={initialItems} layout={layout} />
    </ReaderPaperLayout>
  </ErrorBoundary>
);

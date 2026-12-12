import type { CDPSession } from "@playwright/test";
import {
  HEAP_SAMPLE_INTERVAL_MS,
  MAX_HEAP_SAMPLES,
} from "./performance-constants";
import type { CaptureToken, HeapSample, HeapTrend } from "./performance-types";

export interface HeapUsageResponse {
  usedSize: number;
  totalSize: number;
  embedderHeapUsedSize: number;
  backingStorageSize: number;
}

export class ChromiumHeapSampler {
  private readonly samples: HeapSample[] = [];
  private readonly cdp: CDPSession;
  private nextSequence = 0;
  private droppedSamples = 0;
  private unavailableReason: string | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private sampling = false;

  constructor(cdp: CDPSession) {
    this.cdp = cdp;
  }

  async start(): Promise<void> {
    await this.takeSample();
    this.timer = setInterval(() => {
      this.takeSample().catch((error: unknown) => {
        this.unavailableReason =
          error instanceof Error ? error.message : String(error);
      });
    }, HEAP_SAMPLE_INTERVAL_MS);
  }

  async takeSample(): Promise<void> {
    // biome-ignore lint/suspicious/noUnnecessaryConditions: both flags change across awaits and timer callbacks
    if (this.sampling || this.unavailableReason) {
      return;
    }

    this.sampling = true;
    try {
      const usage = (await this.cdp.send(
        "Runtime.getHeapUsage"
      )) as HeapUsageResponse;

      if (
        !(Number.isFinite(usage.usedSize) && Number.isFinite(usage.totalSize))
      ) {
        this.unavailableReason = "Chromium returned invalid heap usage data";
        return;
      }

      if (this.samples.length >= MAX_HEAP_SAMPLES) {
        this.samples.shift();
        this.droppedSamples += 1;
      }

      this.nextSequence += 1;
      this.samples.push({
        sequence: this.nextSequence,
        capturedAt: new Date().toISOString(),
        usedBytes: usage.usedSize,
        totalBytes: usage.totalSize,
        embedderHeapUsedBytes: usage.embedderHeapUsedSize,
        backingStorageBytes: usage.backingStorageSize,
      });
    } catch (error) {
      this.unavailableReason =
        error instanceof Error ? error.message : String(error);
    } finally {
      this.sampling = false;
    }
  }

  nextSampleSequence(): number {
    return this.nextSequence + 1;
  }

  droppedCount(): number {
    return this.droppedSamples;
  }

  summarize(token: CaptureToken): HeapTrend {
    const phaseSamples = this.samples.filter(
      (sample) => sample.sequence >= token.heapStartSequence
    );
    const usedSizes = phaseSamples.map((sample) => sample.usedBytes);
    const firstUsedBytes = usedSizes[0] ?? null;
    const lastUsedBytes = usedSizes.at(-1) ?? null;

    return {
      source: "Chrome DevTools Protocol Runtime.getHeapUsage",
      supported: phaseSamples.length > 0 && !this.unavailableReason,
      unavailableReason: this.unavailableReason,
      sampleIntervalMs: HEAP_SAMPLE_INTERVAL_MS,
      sampleCount: phaseSamples.length,
      droppedSamples: this.droppedSamples - token.heapDroppedAtStart,
      firstUsedBytes,
      lastUsedBytes,
      deltaUsedBytes:
        firstUsedBytes === null || lastUsedBytes === null
          ? null
          : lastUsedBytes - firstUsedBytes,
      minimumUsedBytes: usedSizes.length ? Math.min(...usedSizes) : null,
      maximumUsedBytes: usedSizes.length ? Math.max(...usedSizes) : null,
      interpretation:
        this.unavailableReason ??
        "Short-run trend only; this does not establish or rule out a memory leak.",
    };
  }

  async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    await this.takeSample();
  }
}

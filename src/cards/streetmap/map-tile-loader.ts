export const keyOf = (level: number, x: number, y: number) =>
  `${level}/${x}/${y}`;

/**
 * Decoded tiles are 1 MB each (512 x 512 RGBA). A full frame at 3 device px
 * per frame px takes up to 84 tiles at a level never coarser than the
 * screen, plus the backdrop's: keep that with a little room to pan.
 */
const MAX_CACHED_TILES = 120;
const MAX_LOADS = 8;
/**
 * The cache, queue and decoding of tile images: loads a few at a time, keeps
 * the most recently used ones and the pinned backdrop.
 */
export class TileLoader {
  protected readonly cache = new Map<string, HTMLImageElement>();
  protected readonly loading = new Set<string>();
  protected readonly onLoad: () => void;
  protected readonly pinned = new Set<string>();
  protected queue: { key: string; url: string }[] = [];
  /** Set once destroyed: loads still in flight are then dropped. */
  protected readonly life: { destroyed: boolean } = { destroyed: false };

  constructor(onLoad: () => void) {
    this.onLoad = onLoad;
  }

  destroy() {
    this.life.destroyed = true;
    this.queue = [];
    this.cache.clear();
  }

  protected touch(key: string) {
    const image = this.cache.get(key);
    if (image) {
      // Most recently used last.
      this.cache.delete(key);
      this.cache.set(key, image);
    }
    return image;
  }

  protected pump() {
    while (this.loading.size < MAX_LOADS && this.queue.length > 0) {
      const next = this.queue.shift();
      if (!next || this.cache.has(next.key) || this.loading.has(next.key)) {
        continue;
      }
      this.load(next.key, next.url);
    }
  }

  private load(key: string, url: string) {
    this.loading.add(key);
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    image
      .decode()
      .then(
        () => {
          if (this.isDestroyed()) {
            return;
          }
          this.cache.set(key, image);
          this.evict();
          this.onLoad();
        },
        () => {
          // A tile that fails leaves its coarser stand-in.
        }
      )
      .finally(() => {
        this.loading.delete(key);
        if (!this.isDestroyed()) {
          this.pump();
        }
      });
  }

  protected isDestroyed(): boolean {
    return this.life.destroyed;
  }

  private evict() {
    for (const key of this.cache.keys()) {
      if (this.cache.size <= MAX_CACHED_TILES) {
        return;
      }
      if (!this.pinned.has(key)) {
        this.cache.delete(key);
      }
    }
  }
}

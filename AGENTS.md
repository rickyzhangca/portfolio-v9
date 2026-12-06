# AGENTS.md

Agent reference for `portfolio-v9`.
This is a Vite + React + TypeScript app with Tailwind, Jotai, and Vitest.
Use `pnpm` only (`packageManager` is pinned in `package.json`).

## Runtime and tooling snapshot
- Node-based frontend app, ESM (`"type": "module"`).
- Bundler: Vite 8 (Rolldown).
- Styling: Tailwind CSS v4.
- State: Jotai + local React state/reducers.
- Testing: Vitest (`happy-dom`) + Testing Library.
- Lint/format: Biome, extended from `ultracite` presets.

## Commands
- Install dependencies: `pnpm install`
- Start dev server (generates validated article content first): `pnpm dev`
- Build (content generation, Router typegen, TS project refs, static prerender and artifact verification): `pnpm build`
- Preview static build output in `dist/client`: `pnpm preview`
- Validate/generate article catalogue, loaders, sitemap, share images: `pnpm content:generate`
- Format check: `pnpm format`
- Format write: `pnpm format:write`
- Lint check: `pnpm lint`
- Lint write/fix: `pnpm lint:write`
- Clean style pass (format + lint write): `pnpm clean`
- Run tests once (CI mode): `pnpm test`
- Run tests with coverage: `pnpm coverage`
- Browser regression tests: `pnpm build && pnpm test:e2e` (first run: `pnpm exec playwright install chromium firefox webkit`)
- Development initialization regression: `PW_DEV=1 pnpm test:e2e e2e/canvas-origin.spec.ts --project=desktop`. CI also runs this against WebKit and Firefox. The dev-server mode requires port 4173 to be free.
- Visual regression tests: `PW_VISUAL=1 pnpm test:e2e --project=visual-chromium` after building. Committed baselines target Ubuntu 24.04 and the lockfile's Chromium version; do not generate Linux-named references on macOS.
- Initial JavaScript budget: `pnpm build && pnpm check:bundle`
- Interaction performance report: `pnpm test:perf` (builds production assets, then runs three repetitions on a separate preview port, 4174)
- Uncapped WebGPU desk-lamp benchmark & PSNR check: `pnpm build && pnpm test:perf:lamp` (runs Chromium with `--disable-frame-rate-limit --disable-gpu-vsync` on port 4176 so the GPU stays clocked up; supports `BENCH_WIDTH`/`BENCH_HEIGHT`/`BENCH_DPR` and `--save-baseline <dir>` / `--compare <dir>`)
- Performance options: `PERF_REPETITIONS=1 pnpm test:perf` for a smoke run; `PERF_CPU_THROTTLE_RATE=4 pnpm test:perf` for CPU-only throttling, not physical-device emulation. Run serially without competing browser/build workloads.
- Browser test and performance tooling is type-checked by `pnpm build` through `tsconfig.browser-tests.json`.

## Canvas ownership and regression gates
- `initialItems` is a mount-time scene baseline. Parent rerenders do not reload it; use a new React `key` to replace a scene. The canvas has no reset control; `resetItems` in `use-canvas-state` still returns to that baseline.
- `use-canvas-state` owns committed item and viewport state; `use-canvas-viewport` owns the live transform, pending animation frames and settled commits (including reset and momentum).
- `use-canvas-interactions` owns activation/close commands, stack pages and return positions. Canvas owns local documents; the persistent route session owns article selection. Background interaction locks derive from both and from canvas visibility.
- Bind item IDs at `CanvasItemRenderer`, not in persistent callback maps. Callbacks must observe the latest configuration.
- Shared fan/swag geometry and fun-stack dimensions live in `src/lib/card-layout.ts`; renderers and auto-pan must use the same definitions.
- Measure untransformed border-box dimensions (`ResizeObserver.borderBoxSize`, falling back to `offsetHeight`), not transformed screen bounds. Fun-project detail offsets follow actual heights; allow only one settled-layout auto-pan refinement per expansion, cancelled by user input, resize, reset, close or another activation.
- Canvas viewport containers use `overflow: clip`, not `hidden`: native focus scrolling must not create a second coordinate offset outside the transform controller. Keep the keyboard-activated oversized-collection anchor regression.
- Canvas coordinates start at the top-left; keep `centerOnInit` disabled and explicitly override the transform library's `fit-content` dimensions with `!w-full !h-full`. Its injected CSS can otherwise override layered Tailwind utilities in development and center a zero-sized scene at half the viewport.
- Screen-dependent layout lives in `src/lib/canvas-layout.ts`. `App` picks the layout and scene once at mount from `window.innerWidth` (below 640px is compact) and provides it through `CanvasEnvironmentContext`; never re-derive it per render, because the scene positions and the reveal rules must agree. Desktop values are the original constants (`EXPAND_MAX_PER_ROW`, `SWAG_LAYOUT`, `FUN_STACK_LAYOUT`), so desktop geometry is unchanged. Compact reveals one column (`stackColumns: 1`, two smaller swag columns, fun-project cards as wide as the screen) and `src/lib/auto-pan.ts` slides the camera onto that content, pinned to the top, instead of centering cover plus content. Compact scene positions come from `src/scenes/compact-scene.ts`, which re-flows the desktop scene into one column and narrows project cards that would not fit.
- Touch input: coarse pointers pan from anywhere (`panning.excluded` is empty, the wrapper is `touch-none`) and cards are not draggable there, so a swipe never lifts the card under it. A long-press pickup was tried and dropped: Chromium can deliver the first touchmove hundreds of milliseconds late, and a hold timer then beats a slow swipe. `useIgnoreSyntheticMouseEvents` drops the mousedown/mouseup replayed after a tap, because react-zoom-pan-pinch listens for mousedown on `window` and cancels camera animations. `touchcancel` is forwarded to the library, which only listens for touchend. Touch has no Escape or hover: a Close button appears while a stack or the focused laptop is open, and swag labels and sticker notes open on tap. Hit-test stickers by rect, as the hover tooltip does; the base image swallows DOM hit-testing.
- The compact camera is bounded by `src/lib/pan-bounds.ts`: sideways panning is locked (`lockAxisX`) except around the focused laptop, and `useCanvasViewport` clamps drags and momentum to the resting scene, the opened item's content box (`getExpandedContentBox` in `auto-pan.ts`, using the measured fun-project height), which keeps `CLOSE_BUTTON_CLEARANCE_PX` below it so the last lines scroll clear of the fixed Close pill or the enlarged laptop. Our own `panTo` moves skip the clamp while `instance.isAnimating`, and end inside the bounds by construction because reveal targets and bounds share the same box. Desktop layouts return no bounds and keep free panning.
- The compact layout does not render `CanvasControls` (colour scheme, playground). Phone e2e must not rely on them.
- The canvas controls use Liquid Glass UI (https://liquidglass.onemorethink.dev/, MIT), vendored verbatim in `src/components/liquid-glass/` on top of `@ui-sdk/core` and `@ui-sdk/react` (pinned exactly; they are betas). Never edit those files: customise through props and classes, and update by copying a newer release over them. The readers' controls use the same kit: `src/components/documents/reader-toolbar.tsx` holds a standalone round `GlassButton` back control (`Dialog.Close` in `ReaderShell`, a `Link` on the standalone article page) and the page's actions beside it (a `GlassButton` for the resume's Download PDF, `GlassButtonGroup` links for the article languages, from `glass-button-group.tsx` at the same release). Each is 56px tall, as the dark pill they replaced, 8px apart, in tinted glass (white, dark grey at night; the back button inverted, black by day and white at night): clear glass bends a picture of the page, and a rubber-band overscroll is invisible to scripts (scroll positions stay clamped, no event fires), so the text inside clear glass stood still while the page bounced. Clear glass bends a picture of the page that `dom-snapshot.ts` paints from `<body>` down, and it skips an empty box with everything inside it: body therefore keeps `min-height: 100dvh` (the canvas is all fixed, so it was 0px tall and every clear glass bent a blank page). Biome skips that folder. The glass draws with WebGL2 and refracts a DOM snapshot of the page behind it; without WebGL2 each component falls back to plain CSS. Its dark styles follow the `dark` class Nocturne puts on the root. The toolbar is one upright column at the bottom right: the colour scheme tabs on top, then the playground `GlassPopover` at the foot (with `over="edge"` it can only grow up or down, so it opens upward over the column). The kit has no props for the popover's pace or its opening flash, so `playground-glass.ts` sets its exported tuning objects (read every frame), never its files: `QUICK.morph.open` 1.8 (in place by ~470ms; the default ~850ms read as slow and `quick`'s 250ms as abrupt) with `tempo="quick"` keeping the 200ms close, and at night every press and landing light (`GLOW`, `GLOW_SMALL`, `MORPH_GLOW`, `MORPH_GLOW_SMALL`, via `setGlassNight`) at 15% of its `amount`, because on dark glass the light glares: the popover opened in a blue-grey flash (with none it opens black) and the scheme lens landed near white and dimmed for over a second. The popover's grey hairline in dark is the kit's own surface rim (`LINE`, 0.3px white at 79%, not exported); the previews stop 1.5px short of the edges so it runs unbroken. There is no reset control.
- `ColorSchemeControl` uses a vertical SDK `SegmentedControl` on a still `GlassCard`. Clicks use the kit's `GlassLens`. Keep the radio colours free of CSS transitions: the lens snapshots the computed icon colour at launch and retains it until it hands back to the live icon. It only drags horizontally, so after 4px of vertical travel the track captures the pointer and replaces it with one `GlassLayer` that follows Y continuously, even between radios. Keep the checked radio, lamp and storage unchanged until release. Release selects the nearest stop; cancellation leaves the choice alone.
- At night the scheme card wears the button's dark glass (the kit's black tint at 0.6, a 12% rim line, `SCHEME_CARD_OPTICS`) and the tabs' well drops to 3% white. The glass reads light or dark from what it sits on only when laid out, resized, changed or hovered, never when the page turns, so after a reload at night it could stay white until hovered: the toolbar carries the same near-invisible wash as the tabs, and `CanvasControls` dispatches `glass-measure` whenever the root's class changes. The lens reads its tone from the nearest background, alpha ignored; the page's own glides with `--night` for ~450ms, so the tabs sit on a wash (`bg-white/[0.01] dark:bg-black/[0.01]`) that flips with `dark` at once. Only the click lens remounts on a day/night change, not the focused radios. On a click it reads the new tone on the option just left, then sets off two frames later. Until `data-glass-moving` appears (250ms at most) the destination's flat highlight is hidden and the option just left wears the same pill (`LAUNCH_HIDE` / `LAUNCH_FROM`), avoiding a flash at the destination. Arrow keys and reduced motion jump as before. `colorSchemeAtom` keeps the choice in `localStorage` (`color-scheme`); light is the lit desk, dark is Nocturne, and auto follows `prefers-color-scheme` (`src/lib/color-scheme.ts`, `src/hooks/use-color-scheme.ts`: the default lamp comes on in the resolved mode, and `useSystemColorScheme` follows a system switch while the page is open). The lamp glides between the two, so colours cross-fade. The column's buttons are 40px circles that grow to 44px on coarse pointers (`pointer-coarse:`). The scheme tabs render only while `lightingModeAtom` is not `"off"`, so browsers the lamp skips and GPUs without an adapter never see it, and visitors get no lamp off switch. On local hosts only (`isLocalDevHost` in `src/lib/dev-host.ts`) and where WebGPU exists, a lamp-mode `GlassButton` heads the column (`LampDebugToggle`, `aria-pressed`) to switch the lamp off and back on in the chosen scheme, for comparing the plain DOM rendering other browsers get.
- The playground has Light (only under the lamp) and Repulsion tabs, `GlassTabs` (radio items, not ARIA tabs), and its settings are `CanvasControlSlider`, a `RangeSlider` that prints the value in its unit, its thumb the kit's white pill, set off from the popover's white glass by a box shadow on a clear pill laid over the thumb at its resting size and place (the kit casts a thumb shadow only from partly clear glass, which let the blue fill show through, and it draws track and thumb on one canvas, so a filter on the canvas shaded the track too); the shadow hides while the thumb is held. The Light and Repulsion previews bleed through the popover's padding to its rim; the light preview's lamp only circles (it does not follow the pointer), and its room dims half as much as the desk. Every panel is laid out in one grid cell, the inactive ones invisible, inert and `aria-hidden`, so the popover keeps one height across tabs. Each tab ends in `CanvasControlActions`: Reset and a `GlassPopoverClose` (so the panel only renders inside the popover). Its controls are medium weight, the kit's tab labels included. `springCss` (spring easings compiled to CSS `linear()`) lives in `src/lib/spring-css.ts` for the time machine.
- Scene entrance: `useCanvasEntrance` mounts the scene hidden (`data-entrance="waiting"` on the canvas container), waits for fonts and decoded on-screen images (capped at 1.2s) plus an idle moment, then plays one wave from the top-left (`playing`) and drops the attribute when settled. Delays come from `src/lib/canvas-entrance.ts`; the motion is CSS keyframes in `src/index.css` on the `.canvas-entrance-item` wrapper that `CanvasItemRenderer` puts around each item, opacity and transform only, so it runs on the compositor. Items themselves mount at rest (`initial={false}`); follow-up details (fun-project icons) read `useItemEntrance` and start once their item has landed. Folder papers mount tucked and rise inside their folder's wrapper: sliding them out after the folder landed read as contents arriving late. The fixed controls fade in after the wave inside `.canvas-entrance-chrome`, which carries `relative z-50`: opacity below 1 makes it a stacking context, and without its own z-index the toolbar sank under the scene for the whole fade, so the glass appeared to arrive a second late. The default desk lamp switches on during `waiting` when the WebGPU adapter answers in time, so cards rise already lit; a later answer waits for `done`, because WebGPU setup mid-wave drops frames. While `useDeskLampProbe` is pending, or the lamp is coming on and `DeskLampRoom` has not reported its first shadows (`onShadowsCast`), the entrance stays `waiting` (still within the 1.2s cap): under the lamp cards have no stylesheet shadows, so starting earlier made every shadow appear at once after the wave. Lit folders hold it the same way until their WebGPU surface is ready (`holdFolderReadiness` / `usePendingLitFolders`), so they do not swap from the CSS look to frosted glass after the wave. `hideLampScene` makes those first shadows land without easing, and when the hold lifts they ease for 400ms to wherever the lamp has moved. While `playing`, `holdLampShadows` freezes the lamp's DOM shadows (they ride up inside the wrapper); rewriting filters per frame would re-raster the rising cards. The root's `PortfolioLoading` stays behind the transparent canvas from first paint until the canvas reports its entrance through `onCanvasEntrance`; it is visually empty unless loading passes three seconds, when a plain `SpinnerIcon` fades in. Lamp-on work stays out of the first load: `DeskLampRoom` (dimmed room and shadow loop) is lazy, shadows ease from the stylesheet's to the lamp's while the room dims, and WebGPU pipelines are built with `createRenderPipelineAsync`, because synchronous compiles stall compositing. Browser specs that read card geometry or interact right after load call `waitForCanvasEntrance` from `e2e/fixtures.ts`.
- Project images use viewport-aware native lazy loading; retain eager loading for primary covers. Videos must not start just because hidden measurement content mounts.
- Covers and project screenshots are encoded for 3x screens. Each image in `src/assets/{covers,github,mintlify,mosaic,rbc,wealthsimple}` has a `-2x.webp` sibling sized for its card at 2x (480px covers, 720px screenshots), served to 1x/2x screens through `srcset` by `src/cards/responsive-image.ts`. Create one for every new image there with `cwebp -q 82 -m 6 -sharp_yuv -resize <480|720> 0 <name>.webp -o <name>-2x.webp`; `src/cards/responsive-image.test.ts` fails when a card image lacks it.
- Optional chunks that the first view does not need (swag tooltip labels) wait for `whenPageIdle` (`src/hooks/page-idle.ts`: window load, then idle) so they never compete with first-view images. Swag renders lightweight `SwagImageButton` triggers and mounts one shared lazy `SwagLabel` tooltip for the active hovered/focused/tapped sticker, and defers `<LampSprite>` for off-fold rows (`row > SWAG_MAX_VISIBLE_ROW`) via a shared `IntersectionObserver`. About renders `src/content/about.md` synchronously with `src/lib/simple-markdown.ts` into `.article-prose` so `markdown-renderer` stays lazy for `FunProjectGroup`.
- The swag cover is a silver zip pouch with a clear window (`src/cards/swag-cover/`, `src/lib/swag-bag.ts`). `swag-bag-shader.ts` (WebGL2, so it also runs where the lamp does not) shades a matte satin foil with an embossed diamond knurl (a fine 1.9px emboss on the face, a finer 0.8px knurl on the seals and zip band; flat-faceted pyramids shaded at four rotated-grid samples per pixel, fading to roughness where the zoom cannot resolve them), the top as a real pouch has it (knurled top seal, a strip of loose header film with soft folds, the zip band with its two tracks), a bold one-line title in dead-matte ink (the room never goes black, so ridges keep some light and the foil stays lighter than the ink at night), the glossy PET window and the satin foil inside. GLSL `pow` of a negative base is NaN and draws black: square with `sq`, and clamp bases like `sin(PI * t)`, which dips below zero at t = 1. The film's folds are baked, not drawn: `tools/blender/swag-bag-wrinkles.py` inflates a sealed pouch with Blender's cloth pressure (welds shared by front and back, stiff to bend, only the header and zip band pinned, no gravity) and writes the folds left after taking off the dome to `src/assets/swag/bag-wrinkles.png` (grey, 1.5px per texel, 40 levels per px; rerun it if the bag's geometry changes: `blender -b --factory-startup --python tools/blender/swag-bag-wrinkles.py -- src/assets/swag/bag-wrinkles.png`, ~2.5 min). The live film solver makes the dome, the shader adds the folds. Under the window lies the pile: each whitelisted picture once (`isTextFree` in `src/assets/swag/swag.ts`, deny by default: text-free or nearly so, no repeats), drawn with a soft baked drop shadow onto whatever is under it. `swag-bag.ts` solves a film height field each frame (projected over-relaxation of a membrane welded at the seals and above the zip, puffed by the sealed air into a pillow that floats over the ~0.3px pile, so sticker edges never print through), plus 2D sticker bodies that a fling slides past static friction and opening pours out. Only a press dents the film; hovering unzips the real zip end to end and parts it a little (`BAG_PEEK_OPEN`), and the pile's topmost three stickers (`getBagPeekers`, the last text-free ones, topmost first) slide up across the window in the simulation and out of the slit, where their DOM twins in `swag-group.tsx` rise at the moment and place `getBagPeekTiming` gives. The zip is `src/lib/swag-zip.ts`: 40 latched segments with uneven grips that pop open outward from the middle as the pull loads them. An open neighbour passes the whole pull on, like a crack tip, so any pull unzips the full width (zip pouches cannot part only a little); a harder pull only gapes wider. Neighbours bend like a strip, and closing is a fingertip pressing it shut from one end to the other. The shader reads each segment's drop (`uZipProfile`): the front panel is stiff, so its whole upper part tips down and toward the viewer, bending like a cantilever from ~150px below the zip (`LIP_REACH`, `LIP_LIFT`), shaded in the film's own coordinates so emboss, print and window travel with it, and the slit shows the metallised inside. Lighting: the room the foil reflects is fixed (a softbox high to the upper left, dark walls brighter on the key's side by the key's 3D direction) and the lamp is shaded only as the key, with its highlights rolled off (`soften`). Never orient the environment by the key's 2D azimuth: it flipped 180° as the lamp crossed the bag's middle. Loose stickers fly out along `src/lib/swag-flight.ts` (up out of the zip, one arc over the top, down onto their place, sampled into even keyframes), coming down only once past the bag so none crosses its face; back in is the same path reversed, and the zip waits for the last one (`ZIP_CLOSE_HOLD_S`). The bag is drawn twice: the strip above the parting front track goes into a canvas under the loose DOM stickers (`backCanvas` in `SwagBagContext`), the rest into the cover's canvas over them, so stickers rise out of the slit over the zip's back half and behind the front lip. Motion jumps z-index straight to its last keyframe, so `swag-group.tsx` sets each sticker's z-index on the element at the moment it clears the bag (`getStickerTiming`). The controller and renderer load lazily; the loop sleeps once settled, and under the lamp it redraws in the lamp's frames, lit by the lamp (the horizon strip at night). `FallbackBag` is the CSS bag until the first frame, and stays without WebGL2 or after a lost context. The bag holds the lamp entrance with `holdFolderReadiness`.
- Code blocks use `react-shiki/core` with the pure-JS regex engine and per-language grammar imports (`src/components/code-highlighter.tsx`). Do not switch back to the full `react-shiki` bundle: it fetches a ~230 KB gzip WebAssembly engine and emits hundreds of grammar chunks. Add a grammar to `GRAMMARS` when content needs a new language; unknown languages render as plain text.
- CI runs formatting, lint, coverage, production build, initial-JS budget, Chromium desktop/touch, WebKit desktop/iPhone, Firefox desktop, and Chromium visual regressions on Ubuntu 24.04. Unit coverage includes the Canvas and group integration surfaces.
- CI retries browser failures once for diagnostics but still fails on flaky tests. Async-layout assertions must check eventual geometry, not assume a quiet sample means lazy media has finished loading.
- CI runs browser specs on one worker: parallel browsers on the hosted runner drop animation sampling to a few frames per second. Even then, hosted WebKit and Firefox draw only ~4 frames per paper projection, so assertions that need a mid-motion frame (or a pointer aimed at a moving card) run on Chromium only; per-frame geometry checks run everywhere. Pull pre-recorded frame data from the `paper-projection-frames` trace attachment before loosening a check.
- Visual tests pin the actual Inter (normal/italic) and Playpen Sans fonts, seed content ordering before app modules, and wait for assets plus JS-driven motion. Five baseline states cover initial canvas, GitHub/fun/Swag expansion and About. Generate candidates via CI's `generate_visual_baselines=true` dispatch input, review the artifact, then explicitly commit accepted PNGs. Normal CI must fail on missing or changed snapshots; never auto-approve references or widen tolerances to hide regressions.
- Initial Linux baselines were generated by GitHub Actions run `36240719056` from source `9a02faa` with Playwright 1.63.0, then visually inspected before committing.
- WebKit iPhone emulation does not support Playwright mouse-wheel injection; wheel-dependent scenarios are explicitly skipped there, and CDP touch cancellation is Chromium-only. Device emulation is not a substitute for real iPhone/Safari gestures, backgrounding and GPU testing.
- Per-route JS budgets follow static imports in `dist/client/.vite/manifest.json`: 950 KB raw and 300 KB gzip for Article and Not found, and 990 KB raw and 330 KB gzip for Home (raised from 300 KB for the socials keyboard's lamp-only third, mechanical stop and its tick marks, and the lamp hooks of the lit cards, then for the lit surfaces' adaptive redraw queue and the lamp's playground settings, then by ~19 KB gzip for `liquid-gooey` in the canvas controls (since replaced by Liquid Glass UI), then to 990 KB raw and 330 KB gzip for the lamp shadow hand-offs the cards render (shadow canvases, outline sprites) with room for further lamp work; the lit keyboard, email card and badge load lazily with the lamp). Home also includes its lazily mounted canvas App, while article bodies, highlighter grammars and media remain excluded. Match vendor package paths precisely so lazy highlighter dependencies do not become eager. Do not raise the budget to hide a regression; document intentional product-driven changes.
- Phone and gesture coverage is `e2e/touch.spec.ts`: it runs on the `touch` and `webkit-iphone` projects only, and its CDP swipe cases are Chromium-only. Keep the test that taps must not surface mouse presses; it fails when the echo guard is removed.
- Browser specs live in `e2e/`; Vitest runs colocated `src/**/*.test.{ts,tsx}` and `tools/**/*.test.ts`, not browser/performance specs. Measure frame time and media transfer separately before adding virtualization.
- The isolated performance suite lives in `perf/`, with JSON and text reports in ignored `perf/results/`. It retains real animations and reports observed interaction signals, RAF intervals, long frames, network transfer, and DOM/heap trends. These are lab measurements, not INP, display FPS, or proof of memory leaks. Reports do not impose hard timing gates, and no instrumentation is included in production.
- The lockfile resolves Base UI to 1.8.0: 1.1.0's Slider incorrectly reads the global `event`. Keep the real keyboard-slider regression when updating this dependency.

## Single-test and focused-test recipes
- Generate content before invoking Vitest directly: `pnpm content:generate`
- Run one test file: `pnpm exec vitest run src/lib/utils.test.ts`
- Run one folder/pattern: `pnpm exec vitest run src/components/canvas`
- Run a single test by name: `pnpm exec vitest run -t "repulsion offsets"`
- Run tests matching multiple words: `pnpm exec vitest run -t "canvas controls"`
- Open watch mode directly: `pnpm vitest --watch`
- Watch one file: `pnpm vitest src/hooks/use-draggable.test.ts --watch`
- Update coverage only for current changes (manual): use targeted `pnpm exec vitest run <paths>` first, then `pnpm coverage`

## Project layout
- Document and persistent canvas session shell: `src/router/root.tsx`
- Route configuration: `src/router/routes.ts`, `react-router.config.ts`
- Client canvas app: `src/app.tsx` (loaded on demand by the root shell)
- Route/scene composition: `src/scenes/*`
- Reusable UI: `src/components/**`
- Canvas-specific UI: `src/components/canvas/**`
- Card model/render registry: `src/cards/**`
- Hooks and reducers: `src/hooks/**`
- Pure utilities: `src/lib/**`
- Global state atoms: `src/context/atoms.ts`
- Shared types: `src/types/**`
- Test helpers/providers: `src/test-utils/**`
- Content markdown/assets: `src/content/**`, `src/assets/**`, `public/**`
- Articles: `src/content/articles/<slug>/{meta.json,en.mdx,cn.mdx,assets/}`
- Node content/build tooling: `tools/**` (plus the Blender bake in `tools/blender/`, run by hand); generated `src/content/generated` is ignored and must not be edited
- Feature deep dives: `docs/**` (read on demand, see below)

## Feature deep dives
Four features carry long rendering histories (what was tried, measured and rejected). That history lives in `docs/`, not here, so it only loads when needed. Read the matching file before changing the feature; each starts with a `Current state` section where it supersedes older text.

- `docs/desk-lamp.md`: read before changing the desk lamp, lit surfaces (`lit-surface.ts`, `PaperLighting`, `LampSprite`), keycaps, lamp shadows, the playground's Light tab or the Matrix Sans email font. The lamp is WebGPU and runs only in desktop Chromium and desktop Safari (Firefox stays off; `?lamp=force` skips the browser check). It is lamp-on work, so keep it out of the first-load graph: `DeskLampRoom` and its shaders are lazy, and `desk-lamp.ts` sleeps once the pointer converges (`e2e/lamp-idle.spec.ts` checks it). Judge Safari performance in Safari, not Playwright WebKit.
- `docs/timecar.md`: read before changing the toy time machine car (`src/cards/timecar/`), its charge/departure/arrival effects, the steam bake or the lamp flare. Desktop only (`createCompactScene` drops it); it is the only way into the time machine, and its effect chunk loads on first hover or focus.
- `docs/time-machine.md`: read before changing the time machine (`src/components/time-machine/`, `src/lib/time-machine.ts`, `versions.ts`) or its archived-version frames. Desktop only, one camera over a row of windows; only `openVersion` mounts an archived iframe. Root owns it, so keep it out of the root's static import graph and never drive its camera through React state.
- `docs/streetmap.md`: read before changing the Tiny Toronto street map (`src/cards/streetmap/`, `src/lib/map-fold.ts`, `src/lib/map-view.ts`) or the `/toronto` route. The card rests as a cover image and mounts the lazy `streetmap-sheet.tsx` chunk when focused; `/toronto` replaces itself with `/` and opens the map once the entrance finishes. Tile CORS must allow the site's origin.

## Articles and static rendering
- Requires Node >=22.22.0; use pnpm exclusively.
- React Router Framework Mode uses Vite with `ssr: false`; published articles are prerendered as static HTML.
- Writing is accessed from its canvas folder; there is no `/writing` index page. Article and error-page return links point to `/`.
- Add articles by adding a directory; keep localized titles consistent with available MDX files.
- Cascade layers rank in the order they are first named. Liquid Glass's hoisted `<style>` names `components` before index.css loads, which ranked Tailwind's base reset above every component class (`.article-prose` lost its margins and headings), so the root `Layout` hoists `@layer theme, base, components, utilities;` first (`<style precedence>`, ahead of the kit's).
- Articles, About and the resume share one reading system in `src/index.css`, measured from Apple Newsroom: `.reader-paper` (24px phone gutter with the reader's 20px viewport padding, 56px inset from 640px), `.reader-column` (34em measure, 17px body, 19px from 1024px), `.reader-title`, `.reader-meta` and `.article-prose`. Chinese keeps the sizes with taller line heights via `:lang(zh)`. About renders synchronously into `.article-prose` via `src/lib/simple-markdown.ts`; `MarkdownRenderer` stays lazy for `FunProjectGroup` project cards. Secondary text in documents uses `text-foreground1/65`, since `foreground2` fails contrast for reading copy. The standalone article page uses the same `px-5` viewport padding as `ReaderShell`, so both match the width `ReaderPaperLayout` measures.
- Use h2-h6 inside MDX; ArticleSheet supplies the h1. Imports of local images preserve dimensions and use Vite hashing.
- Content generation validates metadata/MDX, creates Unicode heading IDs and bounded previews, and excludes drafts from client loaders, sitemap and share images.
- Language switching (`LanguageMorph` around `ArticleSheet`) animates the blocks on screen in a ripple from the clicked button; Shift-click plays it 4× slower. Blocks with a translation draft play like a translator at work (read, a pale word-for-word draft with candidate phrasings, then the final wording glides into the target's word order word by word, so lines keep wrapping (a word changing line slides off its old line and in along its new one, fading between, instead of cutting diagonally across the text; `travelKeyframes`), while its ink darkens, so motion and ink finish together; `translation-animator.ts`; Chinese drafts are set solid, and a block's drafts are kept within its final text's width by swapping the longest literals for their shortest phrasing, so drafts rarely need a line the paragraph lacks). Each chunk carries the `lang` of the text it shows: the page's `lang` flips at once, and English set as Chinese wrapped a line longer. A block's height glides straight from old to new while its leading, kept between the two languages' leadings, is chosen each frame so its lines fill that height; text that still needs more room grows the block, clipped while it catches up, never overlapping the next one; other blocks scramble character by character (`src/lib/text-scramble.ts`). Drafts are committed per article in `src/content/articles/<slug>/drafts.json` (schema in `src/lib/translation-drafts.ts`: meaning chunks in Chinese order with `enOrder`, `enLiteral`/`cnLiteral` and alternates) and generated into lazily loaded modules (`src/content/generated/draft-loaders.ts`). They are written once by hand or by an agent, never at build time: `node tools/translation-drafts.ts pairs <slug>` prints the text pairs to draft, `node tools/translation-drafts.ts check <slug> [file]` validates. Drafts match blocks by exact text (whitespace ignored), so editing an article only makes the changed blocks fall back to the scramble; `content:generate` warns about stale or missing drafts and fails on malformed ones. Browser coverage is `e2e/article-language.spec.ts` (lands on the real text, holds the reader's paragraph, reverses midway, reduced motion).
- Heading metadata remains in Node validation only; client article metadata (`src/content/generated/catalogue.ts`, loaded by every route) contains titles, dates and reading times. Bounded card previews and their image imports are generated separately in `src/content/generated/previews.ts`, imported only by the canvas article card, so article and 404 pages do not download them.
- Card previews use ArticlePaper and article-prose at the reader's responsive width, then scale the entire paper into the fixed card frame. The page bleeds past the card's sides (`ARTICLE_CARD_PREVIEW_INSET` is negative, -12): only its blank margins overhang, because the preview frame and the resume/About sheets paint no background of their own (the projection's paper surface does), so the text column fills more of the card. `PaperCardProjection` clips its preview box and fades it out 10px above the card's bottom, since the card content keeps its own 360px height. Resume and About labels sit 8px in, and the page's blank top margin tucks 12px under them. Keep typography and spacing shared; never recreate a separate card layout. ReaderPaperLayout measures the available width with the same reserved scrollbar gutter as the article reader; observers measure untransformed paper dimensions independently of canvas zoom. Article projections use the actual paper's aspect ratio and clip only during layout motion.
- Previews preserve a static prefix with inline formatting, headings, separators, lists, quotes and controlled local images, capped at 16 blocks, 4,000 Unicode characters and 256 nodes. Static `ArticleImage` imports (including aliases) support local image assets, literal dimensions and literal alt/title/className; dynamic props and unsupported MDX/media stop the prefix instead of skipping visible content. Image URLs are generated as deduplicated Vite `?no-inline` imports, never inline asset data or MDX imports. Reuse ArticleImage's dimensions and styling; reserve the exact aspect ratio before loading. One IntersectionObserver per preview assigns image URLs only when they intersect the clipped viewport, because native lazy loading alone can prefetch hidden images in WebKit. Keep native lazy/async loading, card-height clipping and the bottom fade. Canvas previews never load full MDX.
- Motion re-measures every shared-layout node in the canvas's `LayoutGroup` whenever any one of them updates. Tucked cards in a closed folder therefore carry no `layoutId` (they cannot be opened); `PaperCardProjection` stays mounted across open/close and toggles `layoutId` in place so article previews and lit-paper canvases are not rebuilt on frame 0. Giving tucked cards an id again makes their papers jump twice while the folder closes (`e2e/folder-collapse.spec.ts`). Hover peeks are ignored for 700ms after a toggle, because the camera slides covers under and away from a still pointer, and a folder closes its peek once a drag crosses the click threshold.
- Document repulsion takes priority over folder repulsion. Nested article centers come from the visible page's fan layout, including rotation and arc offsets. Repel the cover and sibling cards separately while keeping the active article's shared-layout anchor fixed.
- Keep heavy reader content and canvas scenes out of the root's static import graph. The root renders a hydration-safe canvas placeholder.
- Article clientLoader prepares the browser MDX module before navigation commits; the server loader prepares static rendering separately. Reuse resolved modules synchronously so a Suspense fallback cannot replace the card's body during shared layout motion.
- `tools/fonts` holds OFL-licensed build fonts for share PNGs, never served to browsers: static Inter Regular/SemiBold, instanced from Google Fonts' `Inter[opsz,wght].ttf` at the Display optical size (opsz 32) and subset to the web fonts' Latin range, for Latin, and Noto Sans SC SemiBold subset to CJK ranges. resvg ignores variable axes, so fonts must be static instances, and it moves a whole mixed-script line to its fallback font, so the Noto file must keep no Latin glyphs.
- `src/router/entry.server.tsx` always awaits `allReady` and sets `progressiveChunkSize` to infinity. The default entry waits only for bot user agents, and React outlines completed boundaries above ~12 KB, so long articles were prerendered as a hidden streamed segment behind "Loading article…". `verify-build` fails if a `<template id="B:` boundary reappears.
- SEO identity (site URL, title, description, profile links, schema.org Person) lives in `src/lib/site.ts`, shared by route `meta`, the socials card and `tools/generate-sharing.ts`. Home, articles and 404 own their meta: canonical, Open Graph/Twitter, hreflang with `x-default`, JSON-LD (`WebSite`/`Person`, `BlogPosting`), and `noindex` on 404. Article descriptions come from the intro paragraphs before the first heading (cut at a sentence, else a word); override per locale with `description` in `meta.json`.
- The home page's prerendered HTML is only the canvas placeholder, so `PortfolioLoading` carries a visually hidden site index (article, resume and profile links that appear on keyboard focus) and `HomeRoute` renders a visually hidden h1. Content generation also renders `public/apple-touch-icon.png` (ignored). The site's share image is the committed `public/og.webp` (`SITE_IMAGE`); `/toronto` shares `public/toronto-og.webp`; articles keep their generated title cards. Page titles join with a plain hyphen (`Title - Ricky Zhang`), not an em dash.
- Development watches article changes. `pnpm test` and `pnpm coverage` generate content before running Vitest.
- `tools/finalize-build.ts` normalizes Router's HTML filenames for clean URLs. `tools/verify-build.ts` checks actual rendered bodies, section IDs, language, deployed assets, sitemap, share PNG dimensions and 404 output.
- Deploy `dist/client` (Cloudflare Pages build output directory, not `dist`); assets have immutable caching through `public/_headers`, unknown routes return the generated 404 page with status 404.

## Path aliases and TS config
- Prefer alias imports from `@/` for `src/*` modules.
- Alias is configured in both `vite.config.ts` and `tsconfig*.json`.
- TypeScript is strict; keep code compliant with:
  - `strict`, `noUnusedLocals`, `noUnusedParameters`
  - `noFallthroughCasesInSwitch`
  - `noUncheckedSideEffectImports`
  - `verbatimModuleSyntax`

## Formatting and linting rules
- Biome is the source of truth for formatting and linting.
- Do not introduce ESLint/Prettier-specific directives.
- Keep `noExcessiveCognitiveComplexity` disabled unless explicitly requested.
- VS Code settings expect Biome formatter + explicit organize/fix actions.
- Prefer small, local fixes over broad stylistic rewrites.

## Import conventions
- Import order: Node built-ins, third-party, `@/` aliases, then relative.
- Use `import type` for type-only imports.
- Keep imports organized (Biome can do this).
- Avoid default exports for components unless file already uses one.

## TypeScript conventions
- Prefer `interface` for component props and object contracts.
- Prefer `type` for unions, mapped helpers, and utility composition.
- Avoid `any`; use narrowed unions/generics instead.
- Keep shared domain types close to `src/types/*`.
- Use `as const` for static config/tuple literals.
- In `src/lib`, keep functions pure and DOM-free.

## React and hooks conventions
- Use function components with named exports.
- Keep render paths clear with guard clauses/early returns.
- Use `useMemo`/`useCallback` for expensive or identity-sensitive values.
- Use `useLayoutEffect` when logic depends on measured layout.
- Avoid inline handlers in hot render paths unless memoized.
- Co-locate local state unless it is truly shared (then use atoms).

## State and reducer conventions
- Treat reducer state as immutable.
- For `Map` and array updates, create new copies before writes.
- Return original state when an action is a true no-op.
- Keep action payloads typed; avoid stringly-typed loose payloads.
- Canvas state contracts live in `src/types/canvas.ts`.

## Styling conventions
- Tailwind utilities are primary; avoid ad-hoc CSS when utilities suffice.
- Use `tw(...)` helper from `src/lib/utils.ts` for class composition.
- Keep class strings readable and grouped logically.
- Prefer existing tokens (e.g., background/foreground token classes).
- Use inline style objects only for truly dynamic runtime values.

## Naming and file conventions
- Components: `PascalCase` identifiers.
- Hooks: `useXxx` naming.
- Files for components/hooks/utilities are typically kebab-case.
- Constants: `UPPER_SNAKE_CASE` for module-level constants, otherwise clear `camelCase`.
- Prefer descriptive prop and variable names over abbreviations.

## Error handling expectations
- Use guard clauses for invalid/missing state.
- Preserve behavior of `src/components/error-boundary.tsx`.
- Avoid silent failures; prefer explicit safe fallbacks.
- Add suppression comments (`biome-ignore`) only with a concise reason.

## Testing guidance
- Test files are colocated as `*.test.ts` / `*.test.tsx`.
- Prefer `@testing-library/react` for component behavior.
- Use helpers from `src/test-utils/test-helpers.tsx`.
- Current coverage thresholds (`vitest.config.ts`):
  - Statements: 80
  - Lines: 80
  - Branches: 65
  - Functions: 60
- Prefer behavior assertions over snapshots unless snapshot is clearly justified.

## Accessibility and UX guardrails
- Provide `aria-label` for icon-only buttons.
- Always set `type="button"` on non-submit button controls.
- Preserve keyboard navigation and focus-visible affordances.
- Keep semantic headings/labels intact during refactors.

## Performance guardrails
- Memoize heavy render branches/components when profiling supports it.
- Avoid repeated expensive calculations inside render.
- Use `requestAnimationFrame` for animation-driven updates.
- Use `ResizeObserver` for responsive measurement logic.

## Agent-specific workflow notes
- Make focused changes; avoid broad refactors unless asked.
- Match existing patterns before introducing new abstractions.
- Prefer updating existing files over creating parallel alternatives.
- If scripts/tooling change, update this file in the same PR.

## Commit messages
- Subject format: `type(scope): subject`, where type is one of `feat`, `fix`, `docs`, `perf`, `refactor`, `test`, `chore`, `style`, `build`, `ci`. Omit the scope only when no area fits (`feat: commit in-progress canvas work`).
- Scope names the area changed, in lowercase: `canvas`, `cards`, `writing`, `resume`, `about`, `swag`, `documents`, `deps`, `ui`.
- Subject is imperative, lowercase, has no trailing period, and stays under about 72 characters. Say what changed for a reader, e.g. `fix(canvas): keep auto-pan from overshooting fun cards`.
- Never use placeholder subjects such as `up`, `tweak`, `clean`, `Tests`, `Save uncommitted changes` or `WIP`. Read the diff and describe it.
- Body is optional. Use it for the why or a non-obvious tradeoff, as short wrapped bullets or sentences, not a file list.
- Do not add `Co-Authored-By` or any other attribution trailer, even when tooling suggests one.

## Cursor and Copilot rules status
- `.cursor/rules/`: not present in this repository.
- `.cursorrules`: not present in this repository.
- `.github/copilot-instructions.md`: not present in this repository.
- If any of these files are added later, treat them as authoritative and sync this guide.

## When unsure
- Follow local patterns from neighboring files.
- Choose the smallest correct change.
- Run targeted tests first, then broader checks.
- Document any non-obvious tradeoff in PR/commit notes.

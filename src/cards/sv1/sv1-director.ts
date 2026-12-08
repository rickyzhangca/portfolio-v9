import {
  type AnimationPlaybackControls,
  animate,
  type MotionValue,
  motionValue,
} from "framer-motion";
import {
  getDeskEnvelopePose,
  getInsertedSlidePose,
  getQueueEnvelopePose,
  getSlideInEnvelopePose,
  getSlotMouthPose,
  type Pose,
  rotateOffset,
  toScreenPose,
  type ViewerLayout,
} from "@/lib/slide-layout";
import { ENVELOPE_SIZE, SV1_SIZE } from "@/lib/sv1";

/** A pose as motion values, centre-based, in viewport px. */
export interface PoseValues {
  readonly rotate: MotionValue<number>;
  readonly scale: MotionValue<number>;
  readonly x: MotionValue<number>;
  readonly y: MotionValue<number>;
}

const createPose = (): PoseValues => ({
  rotate: motionValue(0),
  scale: motionValue(1),
  x: motionValue(0),
  y: motionValue(0),
});

const readPose = (values: PoseValues): Pose => ({
  rotate: values.rotate.get(),
  scale: values.scale.get(),
  x: values.x.get(),
  y: values.y.get(),
});

const setPose = (values: PoseValues, pose: Pose) => {
  values.rotate.jump(pose.rotate);
  values.scale.jump(pose.scale);
  values.x.jump(pose.x);
  values.y.jump(pose.y);
};

/**
 * How far a slide is drawn along its envelope (local px, towards the
 * opening) to come clear of it: its top sits 16.5px below the opening and
 * the back sheet's flap reaches past it.
 */
const CLEAR_PULL = ENVELOPE_SIZE.height - 3.5 + 6;

/** Durations in seconds; scaled down to nothing with reduced motion. */
const TIME = {
  back: 0.4,
  closeFly: 0.62,
  lift: 0.82,
  liftStagger: 0.028,
  mouth: 0.36,
  powerOnDelay: 0.24,
  pull: 0.34,
  reflow: 0.6,
  seat: 0.44,
  firstInsertDelay: 0.38,
  tuck: 0.3,
  unseat: 0.28,
} as const;

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const EASE_IN_OUT = [0.65, 0, 0.35, 1] as const;
const EASE_IN = [0.5, 0, 0.75, 0] as const;

export interface DirectorCallbacks {
  /** Whether a slide lies in its envelope (drawn inside it) or is free. */
  setAttached: (index: number, attached: boolean) => void;
  /** Envelopes whose slide is moving sit on top of the column. */
  setRaised: (raised: ReadonlySet<number>) => void;
  /** The slide whose picture the screen shows (in the slot or near it). */
  setScreen: (index: number | null) => void;
  setPower: (on: boolean, fade: "fast" | "slow") => void;
  /** The project the glass card describes; null hides it. */
  setCard: (index: number | null) => void;
  /** The slide seated behind the display, for the controls and keys. */
  setSeated: (index: number | null) => void;
}

/** SV-1's on-screen origin and scale on the desk, for the hand-off. */
export interface DeskFrame {
  readonly origin: { x: number; y: number };
  readonly scale: number;
}

/**
 * Runs the lifted viewer: SV-1 rises from the desk while the envelopes fan
 * into a loose column on the left; a slide is drawn out of its envelope,
 * turned square to the slot and pushed in, the picture sliding onto the
 * screen with it; switching ejects the seated slide back into its envelope
 * as the next one comes. Commands queue: the viewer moves to the latest
 * request once the slide in hand is seated or put away.
 */
export class Sv1Director {
  readonly device = createPose();
  /** 0 on the desk .. 1 lifted: drives the device's shadow. */
  readonly lift = motionValue(0);
  readonly envelopes: PoseValues[];
  readonly slides: PoseValues[];
  /** Each attached slide's draw along its envelope, in local px. */
  readonly pulls: MotionValue<number>[];
  /** How far the screen's slide is in: 0 outside .. 1 seated. */
  readonly insert = motionValue(0);

  private readonly count: number;
  private readonly callbacks: DirectorCallbacks;
  private layout: ViewerLayout;
  private readonly timeScale: number;
  private readonly running = new Set<AnimationPlaybackControls>();
  private readonly raised = new Set<number>();
  private readonly attached: boolean[];
  private screen: number | null = null;
  private seated: number | null = null;
  private target: number | null = null;
  /** Which envelope the column centres on the slot. */
  private focus = 0;
  private busy: boolean;
  private closing: boolean;
  /** Counts runs, so a stopped run's pending steps know to end. */
  private generation = 0;
  private cancel: () => void = () => undefined;
  private cancelled: Promise<void> = Promise.resolve();

  constructor(
    count: number,
    layout: ViewerLayout,
    callbacks: DirectorCallbacks,
    reducedMotion: boolean
  ) {
    this.count = count;
    this.layout = layout;
    this.callbacks = callbacks;
    this.timeScale = reducedMotion ? 0.001 : 1;
    this.busy = false;
    this.closing = false;
    this.envelopes = Array.from({ length: count }, createPose);
    this.slides = Array.from({ length: count }, createPose);
    this.pulls = Array.from({ length: count }, () => motionValue(0));
    this.attached = Array.from({ length: count }, () => true);
    this.slides.forEach((slide, index) => {
      // Lives as long as the director: both are dropped together.
      slide.x.on("change", (x) => {
        if (this.screen === index) {
          this.insert.set(this.getInsertAt(x));
        }
      });
    });
  }

  /**
   * Arms the director for a run (again: development's strict mode mounts,
   * stops and mounts once more).
   */
  start() {
    this.generation += 1;
    this.closing = false;
    this.busy = false;
    this.cancelled = new Promise((resolve) => {
      this.cancel = resolve;
    });
  }

  /** Halts whatever is playing; `start` arms it again. */
  stop() {
    this.closing = true;
    this.cancel();
    this.stopAll();
  }

  get seatedIndex() {
    return this.seated;
  }

  /** The slide the viewer is on or heading to. */
  get currentIndex() {
    return this.target ?? this.seated ?? this.focus;
  }

  // --- Poses ------------------------------------------------------------------

  private getInsertAt(x: number) {
    const mouth = getSlotMouthPose(this.layout).x;
    const seat = getInsertedSlidePose(this.layout).x;
    return Math.min(1, Math.max(0, (x - mouth) / (seat - mouth)));
  }

  private getDevicePose(): Pose {
    const { device } = this.layout;
    return {
      rotate: 0,
      scale: device.scale,
      x: device.x + (SV1_SIZE.width / 2) * device.scale,
      y: device.y + (SV1_SIZE.height / 2) * device.scale,
    };
  }

  private getEnvelopeTarget(index: number) {
    return getQueueEnvelopePose(this.layout, index, this.focus);
  }

  /** A slide drawn `pull` px out of an envelope at `envelope`. */
  private getPulledPose(envelope: Pose, pull: number): Pose {
    const inside = getSlideInEnvelopePose(envelope, false);
    const offset = rotateOffset(0, pull * envelope.scale, envelope.rotate);
    return { ...inside, x: inside.x + offset.x, y: inside.y + offset.y };
  }

  // --- Animation plumbing -----------------------------------------------------

  private play(
    value: MotionValue<number>,
    to: number | number[],
    options: {
      delay?: number;
      duration: number;
      ease?: readonly number[] | (readonly number[])[];
      times?: number[];
    }
  ): Promise<void> {
    const controls = animate(value, to, {
      ...options,
      delay: (options.delay ?? 0) * this.timeScale,
      duration: options.duration * this.timeScale,
      ease: options.ease as never,
    });
    this.running.add(controls);
    const done = new Promise<void>((resolve) => {
      controls.then(resolve, resolve);
    }).finally(() => this.running.delete(controls));
    return Promise.race([done, this.cancelled]);
  }

  private playPose(
    values: PoseValues,
    pose: Pose,
    options: {
      delay?: number;
      duration: number;
      ease?: readonly number[];
    }
  ) {
    return Promise.all([
      this.play(values.x, pose.x, options),
      this.play(values.y, pose.y, options),
      this.play(values.rotate, pose.rotate, options),
      this.play(values.scale, pose.scale, options),
    ]).then(() => undefined);
  }

  private stopAll() {
    for (const controls of this.running) {
      controls.stop();
    }
    this.running.clear();
  }

  private wait(seconds: number) {
    return Promise.race([
      new Promise<void>((resolve) =>
        setTimeout(resolve, seconds * 1000 * this.timeScale)
      ),
      this.cancelled,
    ]);
  }

  private setRaised(index: number, raised: boolean) {
    if (raised === this.raised.has(index)) {
      return;
    }
    if (raised) {
      this.raised.add(index);
    } else {
      this.raised.delete(index);
    }
    this.callbacks.setRaised(new Set(this.raised));
  }

  private setAttached(index: number, attached: boolean) {
    this.attached[index] = attached;
    this.callbacks.setAttached(index, attached);
  }

  private setScreen(index: number | null) {
    this.screen = index;
    this.callbacks.setScreen(index);
    this.insert.set(
      index === null ? 0 : this.getInsertAt(this.slides[index]?.x.get() ?? 0)
    );
  }

  // --- Commands -----------------------------------------------------------------

  /** Places everything on the desk, where the card drew it. */
  placeOnDesk(desk: DeskFrame) {
    setPose(
      this.device,
      toScreenPose(
        {
          rotate: 0,
          scale: 1,
          x: SV1_SIZE.width / 2,
          y: SV1_SIZE.height / 2,
        },
        desk.origin,
        desk.scale
      )
    );
    this.lift.jump(0);
    this.envelopes.forEach((values, index) => {
      setPose(
        values,
        toScreenPose(getDeskEnvelopePose(index), desk.origin, desk.scale)
      );
    });
  }

  /** Lifts SV-1 off the desk, fans the envelopes out and inserts `index`. */
  async open(index: number) {
    this.focus = index;
    this.target = index;
    const target = this.getDevicePose();
    const lift = { duration: TIME.lift, ease: EASE_OUT } as const;
    // A replaced animation never settles, so each value runs once.
    const device = Promise.all([
      this.play(this.device.x, target.x, lift),
      this.play(this.device.y, target.y, lift),
      this.play(this.device.scale, target.scale, lift),
      // A little tilt as it is picked up, settling square.
      this.play(this.device.rotate, [this.device.rotate.get(), -2.4, 0.8, 0], {
        duration: TIME.lift,
        ease: EASE_IN_OUT,
        times: [0, 0.35, 0.75, 1],
      }),
    ]);
    this.play(this.lift, 1, { duration: TIME.lift, ease: EASE_OUT });
    this.envelopes.forEach((values, envelopeIndex) => {
      this.playPose(values, this.getEnvelopeTarget(envelopeIndex), {
        delay: Math.abs(envelopeIndex - index) * TIME.liftStagger,
        duration: TIME.lift,
        ease: EASE_OUT,
      });
    });
    const run = this.generation;
    this.wait(TIME.powerOnDelay).then(() => {
      if (!this.closing && run === this.generation) {
        this.callbacks.setPower(true, "fast");
      }
    });
    await this.wait(TIME.firstInsertDelay);
    if (run !== this.generation) {
      return;
    }
    await this.settle();
    await device;
  }

  /** Moves to slide `index`, or ejects the seated slide (null). */
  request(index: number | null) {
    if (this.closing) {
      return;
    }
    this.target =
      index === null ? null : Math.min(this.count - 1, Math.max(0, index));
    this.settle();
  }

  /** Steps to the previous (-1) or next (1) slide. */
  step(direction: -1 | 1) {
    this.request(this.currentIndex + direction);
  }

  private async settle() {
    if (this.busy) {
      return;
    }
    this.busy = true;
    // Each move finishes before the next is chosen: requests made meanwhile
    // only change where the loop goes next.
    while (!this.closing && this.target !== this.seated) {
      const from = this.seated;
      const to = this.target;
      this.callbacks.setCard(null);
      if (to !== null) {
        this.focus = to;
      }
      this.reflow();
      const ejection = from === null ? null : this.eject(from);
      if (to === null) {
        // biome-ignore lint/performance/noAwaitInLoops: moves run one after another
        await ejection?.outOfSlot;
        this.callbacks.setPower(false, "slow");
        await ejection?.done;
        continue;
      }
      const drawn = this.draw(to);
      await Promise.all([drawn, ejection?.outOfSlot]);
      if (this.closing) {
        break;
      }
      await this.seat(to);
      if (this.closing) {
        break;
      }
      // Hand back the seated slide's envelope only once the ejected slide is
      // put away, so the column never shuffles under a moving slide.
      await ejection?.done;
    }
    this.busy = false;
  }

  /** The column slides so the focused envelope faces the slot. */
  private reflow() {
    this.envelopes.forEach((values, index) => {
      this.playPose(values, this.getEnvelopeTarget(index), {
        duration: TIME.reflow,
        ease: EASE_OUT,
      });
    });
  }

  /** Draws a slide out of its envelope (still under its front sheet). */
  private async draw(index: number) {
    this.setRaised(index, true);
    const pull = this.pulls[index];
    const envelope = this.envelopes[index];
    const slide = this.slides[index];
    if (!(pull && envelope && slide)) {
      return;
    }
    await this.play(pull, -CLEAR_PULL, {
      duration: TIME.pull,
      ease: EASE_IN_OUT,
    });
    if (this.closing) {
      return;
    }
    setPose(slide, this.getPulledPose(readPose(envelope), -CLEAR_PULL));
    this.setAttached(index, false);
  }

  /** Turns a drawn slide square to the slot and pushes it in. */
  private async seat(index: number) {
    const slide = this.slides[index];
    if (!slide) {
      return;
    }
    this.setScreen(index);
    this.callbacks.setPower(true, "fast");
    await this.playPose(slide, getSlotMouthPose(this.layout), {
      duration: TIME.mouth,
      ease: EASE_IN_OUT,
    });
    if (this.closing) {
      return;
    }
    await this.playPose(slide, getInsertedSlidePose(this.layout), {
      duration: TIME.seat,
      ease: EASE_OUT,
    });
    if (this.closing) {
      return;
    }
    this.seated = index;
    this.callbacks.setSeated(index);
    this.callbacks.setCard(index);
  }

  /**
   * Pulls the seated slide out of the slot and puts it back in its envelope.
   * `outOfSlot` settles once the slot is free for the next one.
   */
  private eject(index: number) {
    this.seated = null;
    this.callbacks.setSeated(null);
    const slide = this.slides[index];
    if (!slide) {
      return { done: Promise.resolve(), outOfSlot: Promise.resolve() };
    }
    const outOfSlot = this.playPose(slide, getSlotMouthPose(this.layout), {
      duration: TIME.unseat,
      ease: EASE_IN,
    }).then(() => {
      if (this.screen === index) {
        this.setScreen(null);
      }
    });
    const done = outOfSlot.then(() => this.putAway(index));
    return { done, outOfSlot };
  }

  /** Returns a free slide to its envelope's place in the column. */
  private async putAway(index: number, fast = false) {
    const slide = this.slides[index];
    const pull = this.pulls[index];
    if (!(slide && pull) || this.attached[index]) {
      return;
    }
    const envelope = this.closing
      ? readPose(this.envelopes[index] ?? this.device)
      : this.getEnvelopeTarget(index);
    await this.playPose(slide, this.getPulledPose(envelope, -CLEAR_PULL), {
      duration: fast ? TIME.back * 0.7 : TIME.back,
      ease: EASE_IN_OUT,
    });
    if (this.closing) {
      return;
    }
    pull.jump(-CLEAR_PULL);
    this.setAttached(index, true);
    if (this.screen === index) {
      this.setScreen(null);
    }
    await this.play(pull, 0, {
      duration: fast ? TIME.tuck * 0.7 : TIME.tuck,
      ease: EASE_OUT,
    });
    this.setRaised(index, false);
  }

  /** Puts everything away and lays SV-1 back down where `desk` says. */
  async close(getDesk: () => DeskFrame | null) {
    if (this.closing) {
      return;
    }
    this.closing = true;
    this.stopAll();
    this.cancel();
    this.target = null;
    this.seated = null;
    this.callbacks.setSeated(null);
    this.callbacks.setCard(null);
    this.callbacks.setPower(false, "fast");
    // The cancelled promise has settled: close runs on fresh timing.
    const run = (
      value: MotionValue<number>,
      to: number,
      duration: number,
      delay = 0
    ) =>
      new Promise<void>((resolve) => {
        animate(value, to, {
          delay: delay * this.timeScale,
          duration: duration * this.timeScale,
          ease: EASE_IN_OUT as never,
        }).then(resolve, resolve);
      });
    const runPose = (
      values: PoseValues,
      pose: Pose,
      duration: number,
      delay = 0
    ) =>
      Promise.all([
        run(values.x, pose.x, duration, delay),
        run(values.y, pose.y, duration, delay),
        run(values.rotate, pose.rotate, duration, delay),
        run(values.scale, pose.scale, duration, delay),
      ]);

    // Free slides slip back into their envelopes as they are.
    const tucks = this.slides.map(async (slide, index) => {
      const pull = this.pulls[index];
      const envelope = this.envelopes[index];
      if (!(pull && envelope)) {
        return;
      }
      if (!this.attached[index]) {
        await runPose(
          slide,
          this.getPulledPose(readPose(envelope), -CLEAR_PULL),
          0.3
        );
        pull.jump(-CLEAR_PULL);
        this.setAttached(index, true);
      }
      if (pull.get() !== 0) {
        await run(pull, 0, 0.24);
      }
    });
    this.setScreen(null);
    await Promise.all(tucks);
    this.raised.clear();
    this.callbacks.setRaised(new Set());

    const desk = getDesk();
    if (!desk) {
      return;
    }
    await Promise.all([
      runPose(
        this.device,
        toScreenPose(
          {
            rotate: 0,
            scale: 1,
            x: SV1_SIZE.width / 2,
            y: SV1_SIZE.height / 2,
          },
          desk.origin,
          desk.scale
        ),
        TIME.closeFly
      ),
      run(this.lift, 0, TIME.closeFly),
      ...this.envelopes.map((values, index) =>
        runPose(
          values,
          toScreenPose(getDeskEnvelopePose(index), desk.origin, desk.scale),
          TIME.closeFly,
          Math.abs(index - this.focus) * TIME.liftStagger * 0.5
        )
      ),
    ]);
  }

  /** Follows a new window size at once. */
  resize(layout: ViewerLayout) {
    this.layout = layout;
    if (this.closing || this.busy) {
      return;
    }
    setPose(this.device, this.getDevicePose());
    this.envelopes.forEach((values, index) => {
      setPose(values, this.getEnvelopeTarget(index));
    });
    if (this.seated !== null) {
      const slide = this.slides[this.seated];
      if (slide) {
        setPose(slide, getInsertedSlidePose(layout));
      }
    }
  }
}

import {
  clampSlideIndex,
  type MossProjectSlide,
  stepStationIndex,
  wrapSlideIndex,
} from "@/lib/moss-project";
import { mossProjects } from "@/scenes/data/moss-projects";

export const getMossSlide = (projectIndex: number, indices: number[]) => {
  const project = mossProjects[projectIndex];
  return project?.slides[
    clampSlideIndex(indices[projectIndex] ?? 0, project.slides.length)
  ];
};

export const getMossStill = (slide: MossProjectSlide | undefined) =>
  slide?.kind === "image" ? slide.src : slide?.poster;

export const getNextMossStill = (
  projectIndex: number,
  slideIndex: number,
  slideIndices: number[]
) => {
  const project = mossProjects[projectIndex];
  if (project.slides.length > 1) {
    return getMossStill(
      project.slides[wrapSlideIndex(slideIndex + 1, project.slides.length)]
    );
  }
  const nextProject = stepStationIndex(projectIndex, 1, mossProjects.length);
  return getMossStill(getMossSlide(nextProject, slideIndices));
};

const firstStill = getMossStill(mossProjects[0].slides[0]);
let warmStill: Promise<HTMLImageElement | null> | null = null;

export const loadMossStill = (
  src: string,
  priority: "auto" | "low"
): Promise<HTMLImageElement | null> => {
  if (src === firstStill && warmStill) {
    return warmStill;
  }
  const image = new Image();
  image.decoding = "async";
  image.fetchPriority = priority;
  const ready = new Promise<HTMLImageElement | null>((resolve) => {
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
  if (src === firstStill) {
    warmStill = ready;
    ready.then((loaded) => {
      if (!loaded) {
        warmStill = null;
      }
    });
  }
  return ready;
};

export const warmFirstMossStill = () => {
  if (firstStill && typeof Image !== "undefined") {
    loadMossStill(firstStill, "auto");
  }
};

export const decodeMossStill = async (image: HTMLImageElement) => {
  if (typeof createImageBitmap === "function") {
    return await createImageBitmap(image).catch(() => image);
  }
  return image;
};

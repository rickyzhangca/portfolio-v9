import {
  createMossCloudQuality,
  requestsMossAdaptiveQuality,
} from "@/lib/moss-cloud-quality";

const QUERY_RESOLVE_COPY_SRC = 0x2_04;
const MAP_READ_COPY_DST = 0x09;
const READ = 0x01;
const BYTES = 16;
const SAMPLE_EVERY = 4;

export const createMossCloudTimer = (device: GPUDevice) => {
  if (
    !(
      requestsMossAdaptiveQuality(window.location.search) &&
      device.features.has("timestamp-query")
    )
  ) {
    return null;
  }
  const querySet = device.createQuerySet({ count: 2, type: "timestamp" });
  const resolved = device.createBuffer({
    size: BYTES,
    usage: QUERY_RESOLVE_COPY_SRC,
  });
  const readback = device.createBuffer({
    label: "Moss cloud timing readback",
    size: BYTES,
    usage: MAP_READ_COPY_DST,
  });
  const quality = createMossCloudQuality();
  let destroyed = false;
  let pending = false;
  let count = 0;
  let generation = 0;
  const resetSamples = () => {
    generation += 1;
    count = 0;
    quality.resetSamples();
  };
  return {
    get scale() {
      return destroyed ? 1 : quality.scale;
    },
    resetSamples,
    begin() {
      count += 1;
      if (destroyed || pending || count < SAMPLE_EVERY) {
        return;
      }
      count = 0;
      const started = generation;
      return {
        writes: {
          beginningOfPassWriteIndex: 0,
          endOfPassWriteIndex: 1,
          querySet,
        },
        resolve(encoder: GPUCommandEncoder) {
          encoder.resolveQuerySet(querySet, 0, 2, resolved, 0);
          encoder.copyBufferToBuffer(resolved, 0, readback, 0, BYTES);
        },
        read() {
          pending = true;
          readback
            .mapAsync(READ)
            .then(() => {
              if (destroyed) {
                return;
              }
              const values = new BigUint64Array(readback.getMappedRange());
              const ms = Number(values[1] - values[0]) / 1e6;
              readback.unmap();
              if (started === generation) {
                quality.sample(ms);
              }
              pending = false;
            })
            .catch((error: unknown) => {
              if (!destroyed) {
                console.warn("Moss World GPU timing unavailable.", error);
                destroy();
              }
            });
        },
      };
    },
    destroy,
  };
  function destroy() {
    if (!destroyed) {
      destroyed = true;
      querySet.destroy();
      resolved.destroy();
      readback.destroy();
    }
  }
};

export type MossCloudSample = ReturnType<
  NonNullable<ReturnType<typeof createMossCloudTimer>>["begin"]
>;

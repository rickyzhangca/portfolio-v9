import type { Page, Request } from "@playwright/test";
import {
  BLOCKED_EXTERNAL_ORIGIN_SET,
  MAX_REQUEST_EVENTS,
  MEDIA_FILE_EXTENSIONS,
} from "./performance-constants";
import type { NetworkRequestEvent } from "./performance-types";

const requestUrlPath = (value: string): string => {
  try {
    const parsed = new URL(value);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return value;
  }
};

const isBlockedExternalFixtureUrl = (value: string): boolean => {
  try {
    return BLOCKED_EXTERNAL_ORIGIN_SET.has(new URL(value).origin);
  } catch {
    return false;
  }
};

const isMediaRequest = (url: string, resourceType: string): boolean => {
  if (resourceType === "media") {
    return true;
  }
  const path = requestUrlPath(url).toLowerCase().split("?")[0]?.split("#")[0];
  return MEDIA_FILE_EXTENSIONS.some((extension) =>
    (path ?? "").endsWith(extension)
  );
};

export const trackRequests = (page: Page) => {
  const requestRecords: NetworkRequestEvent[] = [];
  const requestRecordByRequest = new WeakMap<Request, NetworkRequestEvent>();
  let droppedRequestEvents = 0;

  page.on("request", (request) => {
    if (isBlockedExternalFixtureUrl(request.url())) {
      return;
    }
    if (requestRecords.length >= MAX_REQUEST_EVENTS) {
      droppedRequestEvents += 1;
      return;
    }

    let startedAtEpochMs = Date.now();
    try {
      const requestStartTime = request.timing().startTime;
      if (Number.isFinite(requestStartTime) && requestStartTime > 0) {
        startedAtEpochMs = requestStartTime;
      }
    } catch {
      startedAtEpochMs = Date.now();
    }
    const record: NetworkRequestEvent = {
      url: requestUrlPath(request.url()),
      resourceType: request.resourceType(),
      startedAt: new Date(startedAtEpochMs).toISOString(),
      startedAtEpochMs,
      startOffsetMs: 0,
      durationMs: null,
      responseStatus: null,
      contentLengthBytes: null,
      isMedia: isMediaRequest(request.url(), request.resourceType()),
      completed: false,
      failure: null,
    };
    requestRecords.push(record);
    requestRecordByRequest.set(request, record);
  });
  page.on("response", (response) => {
    const record = requestRecordByRequest.get(response.request());
    if (!record) {
      return;
    }
    record.responseStatus = response.status();
    const contentLength = response.headers()["content-length"];
    const parsedLength = Number(contentLength);
    if (Number.isFinite(parsedLength) && parsedLength >= 0) {
      record.contentLengthBytes = parsedLength;
    }
  });
  page.on("requestfinished", (request) => {
    const record = requestRecordByRequest.get(request);
    if (!record) {
      return;
    }
    record.durationMs = Math.max(0, Date.now() - record.startedAtEpochMs);
    record.completed = true;
    requestRecordByRequest.delete(request);
  });
  page.on("requestfailed", (request) => {
    const record = requestRecordByRequest.get(request);
    if (!record) {
      return;
    }
    record.durationMs = Math.max(0, Date.now() - record.startedAtEpochMs);
    record.failure = request.failure()?.errorText ?? "Request failed";
    requestRecordByRequest.delete(request);
  });

  return {
    droppedCount: () => droppedRequestEvents,
    requestRecords,
  };
};

import { describe, expect, it } from "vitest";
import { isLocalDevHost } from "./dev-host";

describe("isLocalDevHost", () => {
  it("accepts local development hosts", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]", "app.localhost"]) {
      expect(isLocalDevHost(host)).toBe(true);
    }
  });

  it("rejects deployed and LAN hosts", () => {
    for (const host of ["rickyzhang.me", "192.168.1.4", "localhost.example"]) {
      expect(isLocalDevHost(host)).toBe(false);
    }
  });
});

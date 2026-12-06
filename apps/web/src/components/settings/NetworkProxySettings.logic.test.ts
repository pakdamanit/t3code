import { describe, expect, it } from "vite-plus/test";

import { normalizeProxyUrl } from "./NetworkProxySettings.logic";

describe("normalizeProxyUrl", () => {
  it("adds the default scheme to a bare host and port", () => {
    expect(normalizeProxyUrl(" 127.0.0.1:7777 ", "http")).toBe("http://127.0.0.1:7777");
    expect(normalizeProxyUrl("127.0.0.1:1080", "socks5h")).toBe("socks5h://127.0.0.1:1080");
  });

  it("keeps a full proxy URL and clears on empty input", () => {
    expect(normalizeProxyUrl("http://user:pw@proxy.example:8080/", "http")).toBe(
      "http://user:pw@proxy.example:8080",
    );
    expect(normalizeProxyUrl("   ", "http")).toBe("");
  });

  it("rejects text that is not a proxy address", () => {
    expect(normalizeProxyUrl("ftp://proxy:21", "http")).toBeNull();
    expect(normalizeProxyUrl("not a url", "http")).toBeNull();
  });
});

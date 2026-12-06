import { NetworkProxySettings } from "@t3tools/contracts";
import { assert, describe, it } from "@effect/vitest";
import * as Schema from "effect/Schema";

import {
  applyNetworkProxySettings,
  networkProxyPatch,
  parseScutilProxy,
  withoutPinnedProxyVariables,
} from "./networkProxy.ts";

const settings = (input: Partial<NetworkProxySettings>) =>
  Schema.decodeSync(NetworkProxySettings)(input);

describe("networkProxy", () => {
  it("reads the enabled macOS system proxies and their exceptions", () => {
    const patch = parseScutilProxy(`<dictionary> {
  ExceptionsList : <array> {
    0 : *.local
    1 : 169.254/16
  }
  FTPPassive : 1
  HTTPEnable : 1
  HTTPPort : 7777
  HTTPProxy : 127.0.0.1
  HTTPSEnable : 0
  HTTPSPort : 9999
  HTTPSProxy : 10.0.0.1
  SOCKSEnable : 1
  SOCKSPort : 1077
  SOCKSProxy : 127.0.0.1
}`);
    assert.deepStrictEqual(patch, {
      HTTP_PROXY: "http://127.0.0.1:7777",
      http_proxy: "http://127.0.0.1:7777",
      HTTPS_PROXY: "http://127.0.0.1:7777",
      https_proxy: "http://127.0.0.1:7777",
      ALL_PROXY: "socks5h://127.0.0.1:1077",
      all_proxy: "socks5h://127.0.0.1:1077",
      NO_PROXY: "localhost,127.0.0.1,::1,*.local,169.254/16",
      no_proxy: "localhost,127.0.0.1,::1,*.local,169.254/16",
    });
  });

  it("reads nothing when no system proxy is on", () => {
    assert.deepStrictEqual(parseScutilProxy("<dictionary> {\n  HTTPEnable : 0\n}"), {});
  });

  it("leaves the started-with proxy alone in system mode", () => {
    assert.deepStrictEqual(networkProxyPatch(settings({})), {});
  });

  it("uses the custom fields, falling back to the HTTP proxy for HTTPS", () => {
    const patch = networkProxyPatch(
      settings({ mode: "custom", httpProxy: "http://proxy:8080", noProxy: "" }),
    );
    assert.equal(patch.HTTPS_PROXY, "http://proxy:8080");
    assert.equal(patch.https_proxy, "http://proxy:8080");
    assert.isNull(patch.ALL_PROXY);
    assert.isNull(patch.NO_PROXY);
  });

  it("clears every proxy when off, and keeps a later shell snapshot from bringing it back", () => {
    const env: NodeJS.ProcessEnv = { HTTPS_PROXY: "http://old:1", https_proxy: "http://old:1" };
    applyNetworkProxySettings(env, settings({ mode: "off" }));
    assert.isUndefined(env.HTTPS_PROXY);
    assert.isUndefined(env.https_proxy);
    assert.deepStrictEqual(
      withoutPinnedProxyVariables({ PATH: "/bin", HTTPS_PROXY: "http://shell:2" }),
      { PATH: "/bin" },
    );
    applyNetworkProxySettings(env, settings({}));
    assert.deepStrictEqual(withoutPinnedProxyVariables({ HTTPS_PROXY: "http://shell:2" }), {
      HTTPS_PROXY: "http://shell:2",
    });
  });
});

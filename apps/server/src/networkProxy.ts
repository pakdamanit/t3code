import type {
  ActiveNetworkProxy,
  NetworkProxySettings,
  ShellEnvironmentPatch,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
// @effect-diagnostics-next-line nodeBuiltinImport:off -- one short scutil read at startup, like fixPath's shell probe.
import * as NodeChildProcess from "node:child_process";

export const PROXY_ENV_NAMES = [
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "NO_PROXY",
  "http_proxy",
  "https_proxy",
  "all_proxy",
  "no_proxy",
] as const;

type ProxyEnvironmentPatch = Record<string, string | null>;

const setPair = (patch: ProxyEnvironmentPatch, upper: string, value: string | null) => {
  patch[upper] = value;
  patch[upper.toLowerCase()] = value;
};

const hasProxyVariable = (env: NodeJS.ProcessEnv) =>
  PROXY_ENV_NAMES.some((name) => name !== "NO_PROXY" && name !== "no_proxy" && !!env[name]);

/** Parses `scutil --proxy` (System Settings › Network › Proxies) into proxy variables. */
export function parseScutilProxy(output: string): ProxyEnvironmentPatch {
  const values = new Map<string, string>();
  const exceptions: Array<string> = [];
  let inExceptions = false;
  for (const line of output.split("\n")) {
    if (/^\s*ExceptionsList : <array> \{/.test(line)) {
      inExceptions = true;
      continue;
    }
    if (inExceptions) {
      if (/^\s*\}/.test(line)) inExceptions = false;
      else {
        const entry = /^\s*\d+ : (.+)$/.exec(line)?.[1]?.trim();
        if (entry) exceptions.push(entry);
      }
      continue;
    }
    const match = /^\s*(\w+) : (.+)$/.exec(line);
    if (match?.[1] && match[2]) values.set(match[1], match[2].trim());
  }
  const endpoint = (kind: "HTTP" | "HTTPS" | "SOCKS", scheme: string) => {
    const host = values.get(`${kind}Proxy`);
    if (values.get(`${kind}Enable`) !== "1" || !host) return null;
    const port = values.get(`${kind}Port`);
    return `${scheme}://${host}${port ? `:${port}` : ""}`;
  };
  const patch: ProxyEnvironmentPatch = {};
  const http = endpoint("HTTP", "http");
  const https = endpoint("HTTPS", "http");
  const socks = endpoint("SOCKS", "socks5h");
  if (http) setPair(patch, "HTTP_PROXY", http);
  if (https ?? http) setPair(patch, "HTTPS_PROXY", https ?? http);
  if (socks) setPair(patch, "ALL_PROXY", socks);
  if (Object.keys(patch).length > 0) {
    setPair(patch, "NO_PROXY", ["localhost", "127.0.0.1", "::1", ...exceptions].join(","));
  }
  return patch;
}

/** The proxy variables `settings` asks for; `system` keeps what the server was started with. */
export function networkProxyPatch(settings: NetworkProxySettings): ProxyEnvironmentPatch {
  const patch: ProxyEnvironmentPatch = {};
  if (settings.mode === "system") return patch;
  if (settings.mode === "off") {
    for (const name of PROXY_ENV_NAMES) patch[name] = null;
    return patch;
  }
  setPair(patch, "HTTP_PROXY", settings.httpProxy || null);
  setPair(patch, "HTTPS_PROXY", settings.httpsProxy || settings.httpProxy || null);
  setPair(patch, "ALL_PROXY", settings.socksProxy || null);
  setPair(patch, "NO_PROXY", settings.noProxy || null);
  return patch;
}

export function applyProxyPatch(env: NodeJS.ProcessEnv, patch: ProxyEnvironmentPatch): void {
  for (const [name, value] of Object.entries(patch)) {
    if (value === null) delete env[name];
    else env[name] = value;
  }
}

// Custom and off pin the proxy for this run, so a later desktop shell snapshot must not undo them.
let pinnedByProxySettings = false;
let filledFromSystem = false;
let active: ActiveNetworkProxy | undefined;

/** Hides a password in `http://user:pass@host`; settings already show it to their owner. */
const redact = (value: string | undefined) => {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.password) url.password = "***";
    return url.toString().replace(/\/$/, "");
  } catch {
    return value;
  }
};

/** What agents started by this server use, for the settings screen. */
export const activeNetworkProxy = (): ActiveNetworkProxy | undefined => active;

export function applyNetworkProxySettings(
  env: NodeJS.ProcessEnv,
  settings: NetworkProxySettings,
): void {
  applyProxyPatch(env, networkProxyPatch(settings));
  pinnedByProxySettings = settings.mode !== "system";
  const httpProxy = redact(env.HTTP_PROXY ?? env.http_proxy);
  const httpsProxy = redact(env.HTTPS_PROXY ?? env.https_proxy);
  const socksProxy = redact(env.ALL_PROXY ?? env.all_proxy);
  active = {
    applied: settings,
    source:
      settings.mode !== "system"
        ? "settings"
        : !httpProxy && !httpsProxy && !socksProxy
          ? "none"
          : filledFromSystem
            ? "system"
            : "shell",
    ...(httpProxy ? { httpProxy } : {}),
    ...(httpsProxy ? { httpsProxy } : {}),
    ...(socksProxy ? { socksProxy } : {}),
  };
}

export function withoutPinnedProxyVariables(patch: ShellEnvironmentPatch): ShellEnvironmentPatch {
  if (!pinnedByProxySettings) return patch;
  const next = { ...patch };
  for (const name of PROXY_ENV_NAMES) delete next[name];
  return next;
}

/** A Dock-launched app gets no shell proxy; fall back to the macOS system proxy. */
export const fillSystemProxy = Effect.fn("fillSystemProxy")(function* (
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
) {
  if (platform !== "darwin" || hasProxyVariable(env)) return;
  const output = yield* Effect.try(() =>
    NodeChildProcess.execFileSync("/usr/sbin/scutil", ["--proxy"], {
      encoding: "utf8",
      timeout: 2_000,
    }),
  ).pipe(Effect.orElseSucceed(() => ""));
  const patch = parseScutilProxy(output);
  applyProxyPatch(env, patch);
  filledFromSystem = Object.keys(patch).length > 0;
});

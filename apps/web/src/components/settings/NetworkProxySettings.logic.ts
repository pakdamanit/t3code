const PROXY_PROTOCOLS = new Set(["http:", "https:", "socks:", "socks4:", "socks5:", "socks5h:"]);

/** Adds a scheme to `host:port`, or returns null when the text is not a proxy URL. */
export function normalizeProxyUrl(value: string, defaultScheme: string): string | null {
  const text = value.trim();
  if (text === "") return "";
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `${defaultScheme}://${text}`;
  try {
    const url = new URL(withScheme);
    if (!PROXY_PROTOCOLS.has(url.protocol) || url.hostname === "") return null;
    return withScheme.replace(/\/$/, "");
  } catch {
    return null;
  }
}

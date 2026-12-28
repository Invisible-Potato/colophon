/**
 * Sent with every response (next.config.ts). The browser enforces the claim the product makes: whatever runs on a
 * page, it can fetch from and post to this site only, so opened rows have nowhere else to go by request.
 *
 * Two more parts live elsewhere, because only the build knows them:
 * - Pages are prebuilt with inline scripts of Next's own. `scripts/lock-scripts.mjs` lists the hash of each one in
 *   the page itself, and the browser then refuses any other inline script. Both policies apply, so 'unsafe-inline'
 *   below is what is left if a page is ever served without its list, not what a page normally allows.
 * - `next dev` needs eval and unlisted scripts, so only a production build shows the real policy.
 */
type Directives = Record<string, readonly string[]>;

const SELF = "'self'";
const NONE = "'none'";

const policy = (directives: Directives) =>
  Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(" ")}`)
    .join("; ");

export function pagePolicy(development: boolean) {
  return policy({
    "default-src": [SELF],
    // 'wasm-unsafe-eval' compiles WebAssembly, which is DuckDB. It does not allow eval().
    "script-src": [SELF, "'unsafe-inline'", "'wasm-unsafe-eval'", ...(development ? ["'unsafe-eval'"] : [])],
    // Chart sizes and stagger delays are style attributes.
    "style-src": [SELF, "'unsafe-inline'"],
    "img-src": [SELF, "data:"],
    "font-src": [SELF],
    "connect-src": [SELF],
    "worker-src": [SELF],
    "frame-src": [NONE],
    "object-src": [NONE],
    "base-uri": [NONE],
    "form-action": [SELF],
    "frame-ancestors": [NONE],
  });
}

/** A worker obeys the policy its own script was served with, not the page's. The engine needs very little. */
export const ENGINE_POLICY = policy({
  "default-src": [NONE],
  "script-src": [SELF, "'wasm-unsafe-eval'"],
  "connect-src": [SELF],
});

const CSP = "Content-Security-Policy";

/** For `headers()` in next.config.ts. Where two rules set the same header, the later one wins. */
export function securityHeaders(development: boolean) {
  return [
    {
      source: "/:path*",
      headers: [
        { key: CSP, value: pagePolicy(development) },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
      ],
    },
    { source: "/duckdb/:path*", headers: [{ key: CSP, value: ENGINE_POLICY }] },
  ];
}

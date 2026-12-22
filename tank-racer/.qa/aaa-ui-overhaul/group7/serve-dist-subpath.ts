/**
 * Group 7.3 — strict static server simulating GitHub Pages serving:
 * maps /vibecoding/tank-racer/* -> dist/* (404 for anything else, no SPA
 * fallback masking). `vite preview` can't play this role: it serves dist at
 * the server root, so the built subpath asset URLs 404 through its HTML
 * fallback (the README's "serve dist/ under the same prefix when testing"
 * note). Run: bun .qa/aaa-ui-overhaul/group7/serve-dist-subpath.ts
 */
const PREFIX = "/vibecoding/tank-racer/";
const DIST = new URL("./../../../dist/", import.meta.url);

Bun.serve({
  port: 7444,
  async fetch(req) {
    const path = new URL(req.url).pathname;
    if (!path.startsWith(PREFIX)) {
      return new Response("not found (outside game prefix)\n", { status: 404 });
    }
    let rel = path.slice(PREFIX.length);
    if (rel === "" || rel.endsWith("/")) rel += "index.html";
    const file = Bun.file(new URL(rel, DIST));
    if (!(await file.exists())) {
      return new Response("not found (no such dist file)\n", { status: 404 });
    }
    return new Response(file);
  },
});
console.log(`serving dist/ at http://localhost:7444${PREFIX} (strict 404s)`);

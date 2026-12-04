// Notices when a new version of the page has gone live while it's open, so it can offer a reload instead of running
// old code until someone happens to reload. The server gives each file an ETag that changes with its contents: the
// page notes those of the page and its scripts and styles when it opens, and now and then asks again.

let first = null; // file → its ETag when the page opened

// The page itself and every script and style it loaded from its own site
function files() {
  const own = performance.getEntriesByType("resource").map(e => new URL(e.name))
    .filter(u => u.origin === location.origin && /\.(js|css)$/.test(u.pathname)).map(u => u.pathname);
  return [location.pathname, ...new Set(own)];
}

const etag = file => fetch(file, { method: "HEAD", cache: "no-store" }).then(r => (r.ok ? r.headers.get("etag") : null), () => null);

async function etags() {
  const list = files(), tags = await Promise.all(list.map(etag));
  return new Map(list.map((f, i) => [f, tags[i]]).filter(([, t]) => t));
}

// Whether a file has changed since the page opened. The first time, it notes them all and says no.
export async function isNewVersion() {
  if (!first) { first = await etags(); return false; }
  const now = await etags();
  return [...now].some(([f, t]) => first.has(f) && first.get(f) !== t);
}

import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const dist = new URL("../dist/", import.meta.url);
const files = (await readdir(dist, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && entry.name !== "sw.js")
  .map((entry) => pathToFileURL(join(entry.parentPath, entry.name)))
  .sort((a, b) => a.href.localeCompare(b.href));
const hash = createHash("sha256");
for (const file of files) {
  let contents = await readFile(file);
  if (file.pathname.endsWith(".js")) {
    contents = Buffer.concat([Buffer.from("/* eslint-disable -- Generated Vite bundle. */\n"), contents]);
    await writeFile(file, contents);
  }
  hash.update(file.href.slice(dist.href.length));
  hash.update(contents);
}
const paths = files.map((file) => "./" + file.href.slice(dist.href.length));
const worker = `/* Generated service worker. */
const scope = new URL(self.registration.scope);
const prefix = "aki-campus:" + scope.pathname + ":";
const cacheName = prefix + ${JSON.stringify(hash.digest("hex").slice(0, 16))};
const index = new URL("./index.html", scope).href;
const files = ${JSON.stringify(paths)}.map((path) => new URL(path, scope).href);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(files)));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys
    .filter((key) => key.startsWith(prefix) && key !== cacheName)
    .map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(() => caches.open(cacheName).then((cache) => cache.match(index))));
  } else {
    event.respondWith(caches.open(cacheName).then((cache) => cache.match(event.request))
      .then((response) => response ?? fetch(event.request)));
  }
});
`;
await writeFile(new URL("sw.js", dist), worker);

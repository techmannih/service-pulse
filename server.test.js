import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { server } from "./server.js";

let origin, api;
before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = "http://127.0.0.1:" + server.address().port;
  api = origin + "/api/usage.json";
});
after(() => server.close());

test("a missing observation returns an empty selection with filter metadata", async () => {
  const response = await fetch(
    api + "?service=web-gateway&from=2026-10-19&to=2026-10-19",
  );
  assert.equal(response.status, 200);
  const { rows, dates, services } = await response.json();
  assert.deepEqual(rows, []);
  assert.equal(dates.length, 30);
  assert.equal(services.length, 8);
});

test("one-sided bounds include the first or last observed day", async () => {
  for (const query of ["to=2026-10-01", "from=2026-10-30"]) {
    const { rows } = await (await fetch(api + "?" + query)).json();
    assert.equal(rows.length, 8);
    assert.ok(rows.every((row) => row.date === query.split("=")[1]));
  }
});

test("invalid filters never silently fall back to all services or dates", async () => {
  for (const query of [
    "service=missing",
    "service=",
    "serivce=search",
    "service=search&service=reports",
    "from=",
    "from=2026-10-32",
    "to=2026-09-30",
  ]) {
    const response = await fetch(api + "?" + query);
    assert.equal(response.status, 400, query);
    assert.ok((await response.json()).error);
  }
});

test("the API is read-only and supports HEAD", async () => {
  const post = await fetch(api, { method: "POST" });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("allow"), "GET, HEAD");
  const head = await fetch(api, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.match(head.headers.get("content-type"), /^application\/json/);
  assert.equal(await head.text(), "");
});

test("the site serves its assets and keeps unrelated files private", async () => {
  for (const path of [
    "/",
    "/index.html",
    "/app.js",
    "/chart.js",
    "/metrics.js",
    "/style.css",
  ]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    assert.ok((await response.text()).length);
  }
  assert.equal((await fetch(origin + "/server.js")).status, 404);
  assert.equal((await fetch(origin + "//")).status, 400);
});

test("API accepts inclusive dates and rejects reversed ranges", async () => {
  const result = await fetch(
    api + "?service=search&from=2026-10-09&to=2026-10-09",
  );
  const { rows } = await result.json();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].cost_usd, null);
  assert.equal(rows[0].requests, 273809);
  assert.equal(
    (await fetch(api + "?from=2026-10-10&to=2026-10-09")).status,
    400,
  );
});

test("the HTML points to loadable, versioned scripts and styles", async () => {
  const html = await (await fetch(origin)).text();
  const assets = [
    ...html.matchAll(/(?:href|src)="([^"]+\.(?:js|css)\?v=[^"]+)"/g),
  ];
  assert.equal(assets.length, 2);
  for (const [, path] of assets) {
    const asset = await fetch(new URL(path, origin));
    assert.equal(asset.status, 200);
    if (!path.includes(".js?")) continue;
    const script = await asset.text();
    const imports = [...script.matchAll(/from "(.+?\.js\?v=[^"]+)"/g)];
    assert.equal(imports.length, 2);
    for (const [, modulePath] of imports) {
      const module = await fetch(new URL(modulePath, asset.url));
      assert.equal(module.status, 200);
      assert.match(module.headers.get("content-type"), /javascript/);
    }
  }
});

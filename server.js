import { pathToFileURL } from "node:url";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { load } from "./data.js";

const data = load();
const files = {
  "/": "index.html",
  "/style.css": "style.css",
  "/app.js": "app.js",
  "/metrics.js": "metrics.js",
};
const types = { html: "text/html", css: "text/css", js: "text/javascript" };

export const server = createServer((req, res) => {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  if (pathname === "/api/usage.json") {
    const service = searchParams.get("service");
    const from = searchParams.get("from") || data.dates[0];
    const to = searchParams.get("to") || data.dates.at(-1);
    res.setHeader("Content-Type", "application/json");
    if (
      (service && !data.services.includes(service)) ||
      !data.dates.includes(from) ||
      !data.dates.includes(to) ||
      from > to
    ) {
      return res
        .writeHead(400)
        .end(JSON.stringify({ error: "Invalid service or date range" }));
    }
    const rows = data.rows.filter(
      (r) =>
        (!service || service === r.service) && r.date >= from && r.date <= to,
    );
    return res.end(JSON.stringify({ ...data, rows }));
  }
  if (!Object.hasOwn(files, pathname)) return res.writeHead(404).end();
  const file = files[pathname];
  res.setHeader(
    "Content-Type",
    types[file.split(".").pop()] + "; charset=utf-8",
  );
  res.end(readFileSync(new URL("./docs/" + file, import.meta.url)));
});

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000);
  server.listen(port, "127.0.0.1", () =>
    console.log("http://localhost:" + port),
  );
}

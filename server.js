import { pathToFileURL } from "node:url";
import { createServer } from "node:http";
import { readFile } from "node:fs";
import { load } from "./data.js";

const data = load();
const files = {
  "/": "index.html",
  "/index.html": "index.html",
  "/style.css": "style.css",
  "/app.js": "app.js",
  "/chart.js": "chart.js",
  "/metrics.js": "metrics.js",
};
const types = { html: "text/html", css: "text/css", js: "text/javascript" };

function sendUsage(params, res) {
  res.setHeader("Content-Type", "application/json");
  const invalid = (error) => res.writeHead(400).end(JSON.stringify({ error }));

  // A typo or an ambiguous filter should never silently broaden the result.
  const filters = new Map();
  for (const [key, value] of params) {
    if (
      !["service", "from", "to"].includes(key) ||
      filters.has(key) ||
      !value
    ) {
      return invalid(
        "Use service, from and to at most once each, with nonempty values",
      );
    }
    filters.set(key, value);
  }
  const service = filters.get("service");
  const from = filters.get("from") ?? data.dates[0];
  const to = filters.get("to") ?? data.dates.at(-1);
  if (service && !data.services.includes(service))
    return invalid("Unknown service");
  if (!data.dates.includes(from) || !data.dates.includes(to) || from > to) {
    return invalid(
      "Choose an ordered date range within the dataset (YYYY-MM-DD)",
    );
  }
  const rows = data.rows.filter(
    (r) =>
      (!service || service === r.service) && r.date >= from && r.date <= to,
  );
  res.end(JSON.stringify({ ...data, rows }));
}

export const server = createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.writeHead(405, { Allow: "GET, HEAD" }).end();
  }
  // Parse only local paths. Reject authority-style targets before URL parsing.
  if (!req.url.startsWith("/") || req.url.startsWith("//")) {
    return res.writeHead(400).end();
  }
  const { pathname, searchParams } = new URL("http://localhost" + req.url);
  if (pathname === "/api/usage.json") return sendUsage(searchParams, res);
  if (!Object.hasOwn(files, pathname)) return res.writeHead(404).end();
  const file = files[pathname];
  readFile(new URL("./docs/" + file, import.meta.url), (err, body) => {
    if (err) return res.writeHead(500).end();
    res.setHeader(
      "Content-Type",
      types[file.split(".").pop()] + "; charset=utf-8",
    );
    res.end(body);
  });
});

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const port = Number(process.env.PORT || 3000);
  server.listen(port, "127.0.0.1", () =>
    console.log("http://127.0.0.1:" + server.address().port),
  );
}

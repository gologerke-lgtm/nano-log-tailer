const http = require("node:http");
const { LogTailer } = require("./tailer");
const { LogAlerter } = require("./alerter");

function renderConsoleHtml(files) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>nano-log-tailer</title>
<style>
  body{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;background:#090d16;color:#e2e8f0;margin:0;padding:18px}
  .bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:14px}
  input,select{background:#111827;color:#e2e8f0;border:1px solid #374151;padding:7px 10px;border-radius:6px;font-family:inherit}
  #log{background:#020617;border:1px solid #1e293b;border-radius:8px;padding:12px;height:76vh;overflow-y:auto;font-size:12.5px;line-height:1.55}
  .row{padding:2px 0;border-bottom:1px solid #0f172a;white-space:pre-wrap;word-break:break-all}
  .ERROR,.FATAL{color:#f87171}
  .WARN{color:#fbbf24}
  .INFO{color:#34d399}
  .DEBUG{color:#94a3b8}
</style>
</head>
<body>
<div class="bar">
  <strong>nano-log-tailer</strong>
  <span style="color:#94a3b8;font-size:12px">(${files.join(", ")})</span>
  <select id="lvl">
    <option value="">ALL LEVELS</option>
    <option value="ERROR">ERROR / FATAL</option>
    <option value="WARN">WARN</option>
    <option value="INFO">INFO</option>
  </select>
  <input id="q" placeholder="Filter regex or text..." style="min-width:240px"/>
</div>
<div id="log"></div>
<script>
const box = document.getElementById("log");
const lvl = document.getElementById("lvl");
const q = document.getElementById("q");
const es = new EventSource("/stream");
es.onmessage = (ev) => {
  const entry = JSON.parse(ev.data);
  if (lvl.value === "ERROR" && entry.level !== "ERROR" && entry.level !== "FATAL") return;
  if (lvl.value && lvl.value !== "ERROR" && entry.level !== lvl.value) return;
  if (q.value && !entry.raw.toLowerCase().includes(q.value.toLowerCase())) return;
  const div = document.createElement("div");
  div.className = "row " + entry.level;
  div.textContent = "[" + entry.timestamp + "] [" + entry.level + "] [" + entry.source + "] " + entry.message;
  box.appendChild(div);
  if (box.children.length > 500) box.removeChild(box.firstChild);
  box.scrollTop = box.scrollHeight;
};
</script>
</body>
</html>`;
}

function createLogServer(options = {}) {
  const tailer = new LogTailer(options);
  const alerter = new LogAlerter({
    webhookUrl: options.webhookUrl || null,
    pattern: options.alertPattern || null,
    cooldownMs: options.cooldownMs
  });
  const clients = new Set();

  tailer.on("line", (entry) => {
    const payload = `data: ${JSON.stringify(entry)}\n\n`;
    for (const res of clients) {
      res.write(payload);
    }
    alerter.inspect(entry);
  });

  const server = http.createServer((req, res) => {
    const parsed = new URL(req.url, "http://localhost");

    if (parsed.pathname === "/" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderConsoleHtml(tailer.files));
      return;
    }

    if (parsed.pathname === "/stats" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          {
            ...tailer.getStats(),
            webhookConfigured: Boolean(alerter.webhookUrl),
            alertDeliveries: alerter.deliveries.length
          },
          null,
          2
        )
      );
      return;
    }

    if (parsed.pathname === "/stream" && req.method === "GET") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive"
      });
      for (const entry of tailer.history) {
        res.write(`data: ${JSON.stringify(entry)}\n\n`);
      }
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not Found" }));
  });

  return { tailer, server, alerter };
}

module.exports = { createLogServer, LogTailer, LogAlerter };

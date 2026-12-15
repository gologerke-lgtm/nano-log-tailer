const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createLogServer } = require("../src/server");

test("LogAlerter dispatches webhook alerts with cooldown and SSE /stream emits live events", async () => {
  const received = [];
  const hookServer = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      received.push(JSON.parse(body));
      res.writeHead(200);
      res.end("ok");
    });
  });
  await new Promise((r) => hookServer.listen(0, "127.0.0.1", r));
  const webhookUrl = `http://127.0.0.1:${hookServer.address().port}/alert`;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nano-alert-"));
  const logFile = path.join(tmpDir, "service.log");
  fs.writeFileSync(logFile, "");

  const { tailer, server, alerter } = createLogServer({
    files: [logFile],
    fromStart: true,
    pollIntervalMs: 30,
    webhookUrl,
    cooldownMs: 60000
  });
  tailer.start();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    fs.appendFileSync(logFile, "INFO Boot complete\n");
    fs.appendFileSync(logFile, "ERROR Unhandled promise rejection\n");
    fs.appendFileSync(logFile, "ERROR Second error suppressed by cooldown\n");

    await new Promise((r) => setTimeout(r, 120));
    await alerter.flush();
    assert.equal(received.length, 1);
    assert.equal(received[0].event, "LOG_ANOMALY");
    assert.equal(received[0].entry.level, "ERROR");

    // Verify SSE /stream replays buffered history
    const controller = new AbortController();
    const sseRes = await fetch(`${baseUrl}/stream`, { signal: controller.signal });
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get("content-type"), /text\/event-stream/);
    const reader = sseRes.body.getReader();
    const { value } = await reader.read();
    const chunk = new TextDecoder().decode(value);
    assert.match(chunk, /Boot complete/);
    controller.abort();
  } finally {
    tailer.stop();
    server.close();
    hookServer.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

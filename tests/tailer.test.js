const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createLogServer } = require("../src/server");

test("LogTailer parses JSON and plain-text lines, handles truncation/rotation, and serves /stats", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nano-tail-"));
  const logFile = path.join(tmpDir, "app.log");
  fs.writeFileSync(logFile, "");

  const seen = [];
  const { tailer, server } = createLogServer({
    files: [logFile],
    fromStart: true,
    pollIntervalMs: 40
  });
  tailer.on("line", (entry) => seen.push(entry));
  tailer.start();

  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    fs.appendFileSync(logFile, JSON.stringify({ level: "error", msg: "DB connection failed", service: "api" }) + "\n");
    fs.appendFileSync(logFile, "2026-12-15T12:00:00Z WARN Disk usage at 85%\n");

    await new Promise((r) => setTimeout(r, 120));
    assert.equal(seen.length, 2);
    assert.equal(seen[0].level, "ERROR");
    assert.equal(seen[0].source, "api");
    assert.equal(seen[1].level, "WARN");

    // Simulate file truncation (logrotate copytruncate)
    fs.writeFileSync(logFile, "INFO Rotated log recovered\n");
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(seen.length, 3);
    assert.equal(seen[2].level, "INFO");

    const res = await fetch(`${baseUrl}/stats`);
    assert.equal(res.status, 200);
    const stats = await res.json();
    assert.equal(stats.counts.TOTAL, 3);
    assert.equal(stats.counts.ERROR, 1);
    assert.equal(stats.counts.WARN, 1);
  } finally {
    tailer.stop();
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

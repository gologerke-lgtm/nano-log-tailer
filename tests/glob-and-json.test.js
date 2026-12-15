const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { LogTailer } = require("../src/tailer");

test("LogTailer expands multi-file globs and picks up newly created matching files", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nano-glob-"));
  const fileA = path.join(tmpDir, "api.log");
  const fileB = path.join(tmpDir, "worker.log");
  fs.writeFileSync(fileA, "INFO API started\n");

  const entries = [];
  const tailer = new LogTailer({
    files: [path.join(tmpDir, "*.log")],
    fromStart: true,
    pollIntervalMs: 30
  });
  tailer.on("line", (e) => entries.push(e));
  tailer.start();

  try {
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(entries.length, 1);
    assert.equal(entries[0].source, "api.log");

    // Create a second file matching *.log after startup
    fs.writeFileSync(fileB, "WARN Worker queue high\n");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(entries.length, 2);
    assert.equal(entries[1].source, "worker.log");
    assert.equal(entries[1].level, "WARN");
  } finally {
    tailer.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("CLI --json streams valid single-line NDJSON objects", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nano-json-cli-"));
  const logFile = path.join(tmpDir, "events.log");
  fs.writeFileSync(logFile, "ERROR Payment gateway timeout\n");

  const child = spawn(process.execPath, [
    path.resolve("bin/cli.js"),
    logFile,
    "--from-start",
    "--json"
  ]);

  try {
    const line = await new Promise((resolve, reject) => {
      let stdout = "";
      const timer = setTimeout(() => reject(new Error("Timed out waiting for NDJSON output")), 3000);
      child.stdout.on("data", (chunk) => {
        stdout += chunk.toString("utf8");
        const idx = stdout.indexOf("\n");
        if (idx !== -1) {
          clearTimeout(timer);
          resolve(stdout.slice(0, idx));
        }
      });
      child.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    const parsed = JSON.parse(line);
    assert.equal(parsed.level, "ERROR");
    assert.equal(parsed.source, "events.log");
    assert.equal(parsed.message, "ERROR Payment gateway timeout");
  } finally {
    child.kill("SIGKILL");
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

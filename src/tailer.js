const fs = require("node:fs");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { parseLogLine } = require("./parser");

class LogTailer extends EventEmitter {
  constructor(options = {}) {
    super();
    this.files = (options.files || []).map((f) => path.resolve(f));
    this.pollIntervalMs = Number(options.pollIntervalMs || 250);
    this.maxHistory = Number(options.maxHistory || 200);
    this.fromStart = Boolean(options.fromStart);
    this.state = new Map();
    this.history = [];
    this.counts = { TOTAL: 0, INFO: 0, WARN: 0, ERROR: 0, FATAL: 0, DEBUG: 0 };
    this.timers = [];
    this.watchers = [];
  }

  start() {
    for (const filePath of this.files) {
      this._initFile(filePath);
    }
  }

  stop() {
    for (const t of this.timers) clearInterval(t);
    for (const w of this.watchers) w.close();
    this.timers = [];
    this.watchers = [];
  }

  _initFile(filePath) {
    let offset = 0;
    let inode = null;

    if (fs.existsSync(filePath)) {
      const stat = fs.statSync(filePath);
      inode = stat.ino;
      offset = this.fromStart ? 0 : stat.size;
    }

    this.state.set(filePath, { offset, inode, remainder: "" });

    if (this.fromStart && offset === 0 && fs.existsSync(filePath)) {
      this._readNewBytes(filePath);
    }

    const dir = path.dirname(filePath);
    if (fs.existsSync(dir)) {
      const watcher = fs.watch(dir, (_, filename) => {
        if (!filename || path.resolve(dir, filename) === filePath) {
          this._readNewBytes(filePath);
        }
      });
      watcher.unref();
      this.watchers.push(watcher);
    }

    const timer = setInterval(() => this._readNewBytes(filePath), this.pollIntervalMs);
    timer.unref();
    this.timers.push(timer);
  }

  _readNewBytes(filePath) {
    if (!fs.existsSync(filePath)) return;
    const stat = fs.statSync(filePath);
    const meta = this.state.get(filePath);
    if (!meta) return;

    // Detect log rotation or file truncation
    if (meta.inode !== null && (stat.ino !== meta.inode || stat.size < meta.offset)) {
      meta.offset = 0;
      meta.remainder = "";
    }
    meta.inode = stat.ino;

    if (stat.size <= meta.offset) return;

    const length = stat.size - meta.offset;
    const fd = fs.openSync(filePath, "r");
    const buf = Buffer.allocUnsafe(length);
    try {
      fs.readSync(fd, buf, 0, length, meta.offset);
    } finally {
      fs.closeSync(fd);
    }

    meta.offset = stat.size;
    const text = meta.remainder + buf.toString("utf8");
    const lines = text.split(/\r?\n/);
    meta.remainder = lines.pop() ?? "";

    const source = path.basename(filePath);
    for (const rawLine of lines) {
      if (!rawLine.trim()) continue;
      const entry = parseLogLine(rawLine, source);
      this.counts.TOTAL++;
      if (this.counts[entry.level] !== undefined) {
        this.counts[entry.level]++;
      }
      this.history.push(entry);
      if (this.history.length > this.maxHistory) {
        this.history.shift();
      }
      this.emit("line", entry);
    }
  }

  getStats() {
    return {
      files: this.files,
      counts: { ...this.counts },
      bufferedLines: this.history.length
    };
  }
}

module.exports = { LogTailer };

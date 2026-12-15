const fs = require("node:fs");
const path = require("node:path");
const { EventEmitter } = require("node:events");
const { parseLogLine } = require("./parser");

function hasGlobMagic(pattern) {
  return /[*?[\]{}]/.test(pattern);
}

class LogTailer extends EventEmitter {
  constructor(options = {}) {
    super();
    this.patterns = [...(options.files || [])];
    this.files = [];
    this.pollIntervalMs = Number(options.pollIntervalMs || 250);
    this.maxHistory = Number(options.maxHistory || 200);
    this.fromStart = Boolean(options.fromStart);
    this.state = new Map();
    this.history = [];
    this.counts = { TOTAL: 0, INFO: 0, WARN: 0, ERROR: 0, FATAL: 0, DEBUG: 0 };
    this.timers = [];
    this.watchers = [];
    this.started = false;
  }

  _resolvePatterns() {
    const resolved = new Set();
    for (const pattern of this.patterns) {
      if (hasGlobMagic(pattern) && typeof fs.globSync === "function") {
        const matches = fs.globSync(pattern);
        for (const m of matches) {
          const full = path.resolve(m);
          if (fs.existsSync(full) && fs.statSync(full).isFile()) {
            resolved.add(full);
          }
        }
      } else {
        resolved.add(path.resolve(pattern));
      }
    }
    return [...resolved];
  }

  start() {
    if (this.started) return;
    this.started = true;

    for (const filePath of this._resolvePatterns()) {
      this._attachFile(filePath, this.fromStart);
    }

    if (this.patterns.some(hasGlobMagic)) {
      const scanTimer = setInterval(() => {
        for (const filePath of this._resolvePatterns()) {
          if (!this.state.has(filePath)) {
            // Newly discovered glob matches are read from byte 0
            this._attachFile(filePath, true);
          }
        }
      }, Math.max(this.pollIntervalMs * 2, 200));
      scanTimer.unref();
      this.timers.push(scanTimer);
    }
  }

  stop() {
    this.started = false;
    for (const t of this.timers) clearInterval(t);
    for (const w of this.watchers) w.close();
    this.timers = [];
    this.watchers = [];
  }

  _attachFile(filePath, readFromStart) {
    if (this.state.has(filePath)) return;
    this.files.push(filePath);

    let offset = 0;
    let inode = null;

    if (fs.existsSync(filePath)) {
      const stat = fs.statSync(filePath);
      inode = stat.ino;
      offset = readFromStart ? 0 : stat.size;
    }

    this.state.set(filePath, { offset, inode, remainder: "" });

    if (readFromStart && offset === 0 && fs.existsSync(filePath)) {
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
      patterns: this.patterns,
      files: this.files,
      counts: { ...this.counts },
      bufferedLines: this.history.length
    };
  }
}

module.exports = { LogTailer };

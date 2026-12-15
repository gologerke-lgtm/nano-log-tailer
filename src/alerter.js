class LogAlerter {
  constructor(options = {}) {
    this.webhookUrl = options.webhookUrl || null;
    this.pattern = options.pattern ? new RegExp(options.pattern, "i") : null;
    this.levels = new Set(options.levels || ["ERROR", "FATAL"]);
    this.cooldownMs = Number(options.cooldownMs ?? 5000);
    this.timeoutMs = Number(options.timeoutMs ?? 4000);
    this.lastSentByKey = new Map();
    this.deliveries = [];
    this.pending = new Set();
  }

  shouldAlert(entry) {
    if (!this.webhookUrl) return false;
    if (this.pattern) {
      return this.pattern.test(entry.raw);
    }
    return this.levels.has(entry.level);
  }

  inspect(entry) {
    if (!this.shouldAlert(entry)) return Promise.resolve(null);

    const key = `${entry.source}:${entry.level}`;
    const now = Date.now();
    const lastSent = this.lastSentByKey.get(key) || 0;
    if (now - lastSent < this.cooldownMs) return Promise.resolve(null);
    this.lastSentByKey.set(key, now);

    const task = this._send(entry, now);
    this.pending.add(task);
    task.finally(() => this.pending.delete(task));
    return task;
  }

  async _send(entry, now) {
    const record = {
      sentAt: new Date(now).toISOString(),
      source: entry.source,
      level: entry.level,
      message: entry.message,
      ok: false,
      status: null,
      error: null
    };

    try {
      const res = await fetch(this.webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "nano-log-tailer/1.0"
        },
        body: JSON.stringify({ event: "LOG_ANOMALY", entry }),
        signal: AbortSignal.timeout(this.timeoutMs)
      });
      record.status = res.status;
      record.ok = res.ok;
      if (!res.ok) record.error = `HTTP_${res.status}`;
    } catch (err) {
      record.error = err.message || "WEBHOOK_FAILED";
    }

    this.deliveries.unshift(record);
    if (this.deliveries.length > 100) this.deliveries.length = 100;
    return record;
  }

  async flush() {
    await Promise.allSettled([...this.pending]);
  }
}

module.exports = { LogAlerter };

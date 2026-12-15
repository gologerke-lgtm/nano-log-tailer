#!/usr/bin/env node
const { parseArgs } = require("node:util");
const { createLogServer } = require("../src/server");

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    port: { type: "string", short: "p", default: "4100" },
    level: { type: "string", short: "l", default: "" },
    json: { type: "boolean", short: "j", default: false },
    webhook: { type: "string", default: "" },
    "alert-pattern": { type: "string", default: "" },
    "cooldown-ms": { type: "string", default: "5000" },
    "from-start": { type: "boolean", default: false },
    web: { type: "boolean", short: "w", default: false },
    help: { type: "boolean", short: "h", default: false }
  }
});

if (values.help || !positionals.length) {
  console.log(`Usage: nano-tail <file-or-glob...> [options]

Options:
  -w, --web                    Start live SSE web console (default port: 4100)
  -p, --port <number>          Web server port (default: 4100)
  -l, --level <level>          Filter terminal output by level (INFO, WARN, ERROR, FATAL)
  -j, --json                   Output each parsed log entry as single-line JSON (NDJSON)
      --webhook <url>          HTTP/HTTPS webhook URL for ERROR/FATAL or pattern alerts
      --alert-pattern <regex>  Custom regex pattern triggering webhook alerts
      --cooldown-ms <ms>       Minimum cooldown between repeated alerts (default: 5000)
      --from-start             Read existing file contents from byte 0
  -h, --help                   Show this help message`);
  process.exit(values.help ? 0 : 1);
}

const useColor = !values.json && !process.env.NO_COLOR && process.stdout.isTTY;
const COLORS = {
  FATAL: "\x1b[31;1m",
  ERROR: "\x1b[31m",
  WARN: "\x1b[33m",
  INFO: "\x1b[32m",
  DEBUG: "\x1b[90m",
  RESET: "\x1b[0m"
};

const { tailer, server } = createLogServer({
  files: positionals,
  fromStart: values["from-start"],
  webhookUrl: values.webhook.trim() || null,
  alertPattern: values["alert-pattern"].trim() || null,
  cooldownMs: Number(values["cooldown-ms"])
});

const levelFilter = values.level.toUpperCase();
tailer.on("line", (entry) => {
  if (levelFilter && entry.level !== levelFilter) return;
  if (values.json) {
    console.log(JSON.stringify(entry));
    return;
  }
  const tag = useColor
    ? `${COLORS[entry.level] || ""}[${entry.level}]${COLORS.RESET}`
    : `[${entry.level}]`;
  console.log(`[${entry.timestamp}] ${tag} [${entry.source}] ${entry.message}`);
});

tailer.start();

if (values.web) {
  const port = Number(values.port);
  server.listen(port, () => {
    console.log(`nano-log-tailer web UI on http://127.0.0.1:${port}`);
  });
}

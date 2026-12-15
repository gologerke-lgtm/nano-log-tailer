# nano-log-tailer

Zero-dependency real-time log file tailer, structured JSON/regex stream parser, webhook anomaly alerter, and Server-Sent Events (SSE) live web console.

## Features

- **Zero external dependencies**: Built strictly on `node:fs`, `node:http`, `node:events`, `node:path`, and `node:util`.
- **Multi-File Globbing & Auto-Discovery**: Tail multiple files or globs (`"./logs/*.log"`, `"./services/**/*.log"`) with automatic pickup of newly created matching files.
- **Inode & Truncation-Aware Tailing**: Streams appended bytes in real time and automatically resets offsets across `logrotate` rotations or file truncations.
- **Structured, Plain-Text & NDJSON Output (`--json`)**: Parses JSON logs (`level`, `msg`, `timestamp`, `service`) or infers severity (`INFO`, `WARN`, `ERROR`, `FATAL`, `DEBUG`), with `--json` NDJSON streaming for pipelines.
- **Live SSE Web Console (`--web`)**: Streams live logs over `GET /stream` to a dark-mode browser console (`GET /`) with level and text filtering.
- **Webhook Anomaly Alerts (`--webhook`)**: Dispatches JSON POST webhooks on `ERROR`/`FATAL` or custom `--alert-pattern` matches with per-source cooldown suppression.

## Quick Start

```bash
# Tail multiple files or globs in the terminal
node bin/cli.js "./logs/*.log" --from-start

# Stream structured NDJSON entries filtered to ERROR level
node bin/cli.js ./app.log --from-start --level ERROR --json

# Start the live SSE web console on http://127.0.0.1:4100
node bin/cli.js ./app.log --web --port 4100

# Alert a webhook on ERROR/FATAL or custom regex matches
node bin/cli.js ./app.log --webhook https://example.com --alert-pattern "ECONNREFUSED|OutOfMemory"

# Run unit and integration tests
npm test

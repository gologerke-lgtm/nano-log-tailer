# nano-log-tailer

Zero-dependency real-time log file tailer, structured JSON/regex stream parser, webhook anomaly alerter, and Server-Sent Events (SSE) live web console.

## Features

- **Zero external dependencies**: Built strictly on `node:fs`, `node:http`, `node:events`, `node:path`, and `node:util`.
- **Inode & Truncation-Aware Tailing**: Streams appended bytes in real time and automatically resets offsets across `logrotate` rotations or file truncations.
- **Structured & Plain-Text Parsing**: Parses JSON logs (`level`, `msg`, `timestamp`, `service`) or infers severity (`INFO`, `WARN`, `ERROR`, `FATAL`, `DEBUG`) and HTTP `4xx`/`5xx` anomalies from plain text.
- **Live SSE Web Console (`--web`)**: Streams live logs over `GET /stream` to a dark-mode browser console (`GET /`) with level and text filtering.
- **Webhook Anomaly Alerts (`--webhook`)**: Dispatches JSON POST webhooks on `ERROR`/`FATAL` or custom `--alert-pattern` matches with per-source cooldown suppression.

## Quick Start

```bash
# Tail one or more files in the terminal
node bin/cli.js /var/log/syslog ./app.log --from-start

# Start the live SSE web console on http://127.0.0.1:4100
node bin/cli.js ./app.log --web --port 4100

# Alert a webhook on ERROR/FATAL or custom regex matches
node bin/cli.js ./app.log --webhook https://example.com --alert-pattern "ECONNREFUSED|OutOfMemory"

# Run unit and integration tests
npm test


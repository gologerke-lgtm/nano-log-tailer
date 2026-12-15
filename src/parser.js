function parseLogLine(rawLine, source = "default") {
  const line = String(rawLine ?? "").trimEnd();
  const now = new Date().toISOString();

  if (line.startsWith("{") && line.endsWith("}")) {
    try {
      const obj = JSON.parse(line);
      const level = String(obj.level || obj.severity || inferLevel(line)).toUpperCase();
      return {
        timestamp: obj.timestamp || obj.time || obj.ts || now,
        level,
        source: obj.service || obj.source || source,
        message: obj.msg || obj.message || line,
        fields: obj,
        raw: line
      };
    } catch {
      // Fall through to plain-text parsing
    }
  }

  return {
    timestamp: extractTimestamp(line) || now,
    level: inferLevel(line),
    source,
    message: line,
    fields: null,
    raw: line
  };
}

function inferLevel(line) {
  if (/\b(FATAL|CRITICAL|PANIC)\b/i.test(line)) return "FATAL";
  if (/\b(ERROR|ERR|EXCEPTION|FAIL|FAILED)\b/i.test(line) || /\s5\d{2}\b/.test(line)) return "ERROR";
  if (/\b(WARN|WARNING)\b/i.test(line) || /\s4\d{2}\b/.test(line)) return "WARN";
  if (/\b(DEBUG|TRACE)\b/i.test(line)) return "DEBUG";
  return "INFO";
}

function extractTimestamp(line) {
  const isoMatch = line.match(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?/);
  return isoMatch ? isoMatch[0] : null;
}

module.exports = { parseLogLine, inferLevel };

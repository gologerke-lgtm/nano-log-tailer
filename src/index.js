const { parseLogLine, inferLevel } = require("./parser");
const { LogTailer } = require("./tailer");
const { LogAlerter } = require("./alerter");
const { createLogServer } = require("./server");

module.exports = { parseLogLine, inferLevel, LogTailer, LogAlerter, createLogServer };

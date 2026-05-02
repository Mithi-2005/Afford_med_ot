const { Log } = require("../../../logging_middleware");

async function createLogEntry({ stack, level, packageName, message }) {
  return Log(stack, level, packageName, message);
}

module.exports = { createLogEntry };

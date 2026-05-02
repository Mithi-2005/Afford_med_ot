const fs = require("fs");
const path = require("path");

class AppLogger {
  constructor(serviceName) {
    this.serviceName = serviceName;
    this.logDir = path.join(process.cwd(), "logs");
    this.logFile = path.join(this.logDir, `${serviceName}.log`);
    fs.mkdirSync(this.logDir, { recursive: true });
  }

  write(level, message, metadata = {}) {
    const entry = {
      timestamp: new Date().toISOString(),
      service: this.serviceName,
      level,
      message,
      metadata
    };

    fs.appendFileSync(this.logFile, `${JSON.stringify(entry)}\n`, "utf8");
  }

  info(message, metadata) {
    this.write("INFO", message, metadata);
  }

  warn(message, metadata) {
    this.write("WARN", message, metadata);
  }

  error(message, metadata) {
    this.write("ERROR", message, metadata);
  }
}

module.exports = { AppLogger };

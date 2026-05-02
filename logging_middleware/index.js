const fs = require("fs");
const path = require("path");
const { loadEnv } = require("../src/lib/loadEnv");

loadEnv();

const ALLOWED_STACKS = new Set(["backend", "frontend"]);
const ALLOWED_LEVELS = new Set(["debug", "info", "warn", "error", "fatal"]);
const BACKEND_PACKAGES = new Set([
  "cache",
  "controller",
  "cron_job",
  "db",
  "domain",
  "handler",
  "repository",
  "route",
  "service",
  "auth",
  "config",
  "middleware",
  "utils"
]);
const FRONTEND_PACKAGES = new Set([
  "api",
  "component",
  "hook",
  "page",
  "state",
  "style",
  "auth",
  "config",
  "middleware",
  "utils"
]);

function ensureLogDir() {
  const logDir = path.join(process.cwd(), "logs");
  fs.mkdirSync(logDir, { recursive: true });
  return logDir;
}

function isValidPackage(stack, packageName) {
  if (stack === "backend") {
    return BACKEND_PACKAGES.has(packageName);
  }
  if (stack === "frontend") {
    return FRONTEND_PACKAGES.has(packageName);
  }
  return false;
}

function writeLocalFallback(entry) {
  try {
    const logDir = ensureLogDir();
    const filePath = path.join(logDir, "middleware.log");
    fs.appendFileSync(filePath, `${JSON.stringify(entry)}\n`, "utf8");
  } catch (error) {}
}

async function Log(stack, level, packageName, message) {
  const normalizedMessage =
    typeof message === "string" ? message.trim().slice(0, 48) : "";
  const entry = {
    timestamp: new Date().toISOString(),
    stack,
    level,
    package: packageName,
    message: normalizedMessage
  };

  if (!ALLOWED_STACKS.has(stack)) {
    throw new Error(`Invalid stack: ${stack}`);
  }
  if (!ALLOWED_LEVELS.has(level)) {
    throw new Error(`Invalid level: ${level}`);
  }
  if (!isValidPackage(stack, packageName)) {
    throw new Error(`Invalid package '${packageName}' for stack '${stack}'`);
  }
  if (normalizedMessage.length === 0) {
    throw new Error("Message must be a non-empty string");
  }

  const token = process.env.AFFORDMED_AUTH_TOKEN;
  if (!token) {
    writeLocalFallback({
      ...entry,
      mode: "local-fallback",
      reason: "AFFORDMED_AUTH_TOKEN missing"
    });
    return {
      logID: null,
      message: "saved locally because auth token is missing"
    };
  }

  const authorization = token.startsWith("Bearer ") ? token : `Bearer ${token}`;

  try {
    const response = await fetch("http://20.207.122.201/evaluation-service/logs", {
      method: "POST",
      headers: {
        Authorization: authorization,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        stack,
        level,
        package: packageName,
        message: normalizedMessage
      })
    });

    if (!response.ok) {
      const body = await response.text();
      writeLocalFallback({
        ...entry,
        mode: "local-fallback",
        reason: `remote logging failed: ${response.status} ${body}`
      });
      return {
        logID: null,
        message: `remote logging failed with status ${response.status}`
      };
    }

    const payload = await response.json();
    writeLocalFallback({
      ...entry,
      mode: "remote-success",
      remoteLogID: payload.logID || null
    });
    return payload;
  } catch (error) {
    writeLocalFallback({
      ...entry,
      mode: "local-fallback",
      reason: error.message
    });
    return {
      logID: null,
      message: `saved locally because remote logging failed: ${error.message}`
    };
  }
}

module.exports = { Log };

const http = require("http");
const url = require("url");
const { Log } = require("../logging_middleware");
const { getVehicleSchedules } = require("./src/services/vehicleSchedulerService");
const { getTopNotifications } = require("./src/services/priorityInboxService");
const { createLogEntry } = require("./src/services/logService");

const PORT = Number(process.env.PORT || 3000);

function writeJson(res, statusCode, payload, startedAt) {
  const responseTimeMs = Date.now() - startedAt;
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "X-Response-Time": `${responseTimeMs}ms`
  });
  res.end(JSON.stringify(payload, null, 2));
}

function getServiceCatalogue() {
  return {
    service: "notification_app_be",
    version: "v1",
    endpoints: [
      {
        method: "GET",
        path: "/health",
        description: "Service health check"
      },
      {
        method: "GET",
        path: "/api/v1/services",
        description: "Lists all service APIs in the project"
      },
      {
        method: "GET",
        path: "/api/v1/vehicle-maintenance-schedule",
        description: "Returns optimized maintenance schedules for all depots"
      },
      {
        method: "GET",
        path: "/api/v1/vehicle-scheduling",
        description: "Alias for the vehicle maintenance scheduling service"
      },
      {
        method: "GET",
        path: "/api/v1/notifications/priority",
        description: "Returns top notifications ranked by priority",
        query: {
          limit: "Optional integer, default 10"
        }
      },
      {
        method: "GET",
        path: "/api/v1/campus-notifications/priority",
        description: "Alias for the campus notifications priority service",
        query: {
          limit: "Optional integer, default 10"
        }
      },
      {
        method: "POST",
        path: "/api/v1/logs",
        description: "Creates a log entry through the logging middleware",
        body: {
          stack: "backend|frontend",
          level: "debug|info|warn|error|fatal",
          package: "allowed package name for the selected stack",
          message: "Non-empty log message"
        }
      }
    ]
  };
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];

    req.on("data", (chunk) => {
      chunks.push(chunk);
    });

    req.on("end", () => {
      const rawBody = Buffer.concat(chunks).toString("utf8").trim();
      if (!rawBody) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(rawBody));
      } catch (error) {
        reject(new Error("Request body must be valid JSON"));
      }
    });

    req.on("error", reject);
  });
}

function parseLimit(value, defaultValue) {
  if (value === undefined) {
    return defaultValue;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error("Query parameter 'limit' must be a positive integer");
  }

  return parsed;
}

async function requestHandler(req, res) {
  const startedAt = Date.now();
  const parsedUrl = url.parse(req.url, true);

  await Log("backend", "info", "route", `${req.method} ${parsedUrl.pathname} started`);

  try {
    if (req.method === "GET" && parsedUrl.pathname === "/health") {
      await Log("backend", "debug", "controller", "Health endpoint responding");
      return writeJson(
        res,
        200,
        {
          status: "ok",
          service: "notification_app_be"
        },
        startedAt
      );
    }

    if (req.method === "GET" && parsedUrl.pathname === "/api/v1/services") {
      await Log("backend", "info", "controller", "Service catalogue endpoint invoked");
      return writeJson(res, 200, getServiceCatalogue(), startedAt);
    }

    if (
      req.method === "GET" &&
      ["/api/v1/vehicle-maintenance-schedule", "/api/v1/vehicle-scheduling"].includes(parsedUrl.pathname)
    ) {
      await Log("backend", "info", "controller", "Vehicle maintenance endpoint invoked");
      const result = await getVehicleSchedules();
      return writeJson(res, 200, result, startedAt);
    }

    if (
      req.method === "GET" &&
      ["/api/v1/notifications/priority", "/api/v1/campus-notifications/priority"].includes(parsedUrl.pathname)
    ) {
      const limit = parseLimit(parsedUrl.query.limit, 10);
      await Log("backend", "info", "controller", `Priority notifications endpoint invoked with limit=${limit}`);
      const result = await getTopNotifications(limit);
      return writeJson(res, 200, result, startedAt);
    }

    if (req.method === "POST" && parsedUrl.pathname === "/api/v1/logs") {
      const payload = await readRequestBody(req);
      const result = await createLogEntry({
        stack: payload.stack,
        level: payload.level,
        packageName: payload.package,
        message: payload.message
      });
      return writeJson(
        res,
        201,
        {
          status: "accepted",
          result
        },
        startedAt
      );
    }

    if (req.method !== "GET" && req.method !== "POST") {
      return writeJson(
        res,
        405,
        {
          error: "Method Not Allowed"
        },
        startedAt
      );
    }

    await Log("backend", "warn", "route", `No route matched ${req.method} ${parsedUrl.pathname}`);
    return writeJson(
      res,
      404,
      {
        error: "Not Found"
      },
      startedAt
    );
  } catch (error) {
    await Log("backend", "error", "handler", `Request failed: ${error.message}`);
    const statusCode = error.message.includes("valid JSON") || error.message.includes("positive integer")
      ? 400
      : 500;
    return writeJson(
      res,
      statusCode,
      {
        error: statusCode === 400 ? "Bad Request" : "Internal Server Error",
        message: error.message
      },
      startedAt
    );
  }
}

const server = http.createServer((req, res) => {
  requestHandler(req, res).catch(async (error) => {
    await Log("backend", "fatal", "handler", `Unhandled server error: ${error.message}`);
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        error: "Internal Server Error"
      })
    );
  });
});

server.listen(PORT, async () => {
  await Log("backend", "info", "service", `Backend server listening on port ${PORT}`);
});

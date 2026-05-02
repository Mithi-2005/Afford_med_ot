const path = require("path");
const { AppLogger } = require("../src/lib/logger");
const { fetchJson } = require("../src/lib/apiClient");
const { ensureDir, writeJson, printJson, writeText } = require("../src/lib/output");

const logger = new AppLogger("vehicle-scheduling");

function sanitizeVehicles(vehicles) {
  const accepted = [];
  const rejected = [];

  for (const vehicle of vehicles) {
    if (
      typeof vehicle.TaskID === "string" &&
      Number.isInteger(vehicle.Duration) &&
      vehicle.Duration > 0 &&
      Number.isInteger(vehicle.Impact) &&
      vehicle.Impact >= 0
    ) {
      accepted.push(vehicle);
    } else {
      rejected.push(vehicle);
    }
  }

  logger.info("Validated vehicle task list", {
    acceptedCount: accepted.length,
    rejectedCount: rejected.length
  });

  return { accepted, rejected };
}

function solveKnapsack(tasks, capacity) {
  const itemCount = tasks.length;
  const dp = Array.from({ length: itemCount + 1 }, () =>
    Array(capacity + 1).fill(0)
  );

  for (let i = 1; i <= itemCount; i += 1) {
    const task = tasks[i - 1];
    for (let hours = 0; hours <= capacity; hours += 1) {
      dp[i][hours] = dp[i - 1][hours];
      if (task.Duration <= hours) {
        const candidate =
          dp[i - 1][hours - task.Duration] + task.Impact;
        if (candidate > dp[i][hours]) {
          dp[i][hours] = candidate;
        }
      }
    }
  }

  const selected = [];
  let remainingHours = capacity;

  for (let i = itemCount; i > 0; i -= 1) {
    if (dp[i][remainingHours] !== dp[i - 1][remainingHours]) {
      const task = tasks[i - 1];
      selected.push(task);
      remainingHours -= task.Duration;
    }
  }

  selected.reverse();

  return {
    totalImpact: dp[itemCount][capacity],
    selectedTasks: selected
  };
}

function summarizeDepot(depot, selectedTasks) {
  const totalDuration = selectedTasks.reduce(
    (sum, task) => sum + task.Duration,
    0
  );
  const totalImpact = selectedTasks.reduce((sum, task) => sum + task.Impact, 0);

  return {
    depotId: depot.ID,
    mechanicHours: depot.MechanicHours,
    totalDuration,
    unusedHours: depot.MechanicHours - totalDuration,
    totalImpact,
    taskCount: selectedTasks.length,
    selectedTasks
  };
}

function buildTextReport(results, source, rejectedVehicles) {
  const lines = [];
  lines.push("Vehicle Maintenance Scheduler");
  lines.push(`Data source: ${source}`);
  lines.push("");

  for (const result of results) {
    lines.push(
      `Depot ${result.depotId} | Hours ${result.mechanicHours} | Used ${result.totalDuration} | Unused ${result.unusedHours} | Impact ${result.totalImpact}`
    );
    for (const task of result.selectedTasks) {
      lines.push(
        `  - ${task.TaskID} | Duration ${task.Duration} | Impact ${task.Impact}`
      );
    }
    lines.push("");
  }

  lines.push(`Rejected invalid vehicle records: ${rejectedVehicles.length}`);
  for (const vehicle of rejectedVehicles) {
    lines.push(`  - ${JSON.stringify(vehicle)}`);
  }

  return `${lines.join("\n")}\n`;
}

async function main() {
  logger.info("Vehicle scheduling execution started");

  const outputDir = path.join(process.cwd(), "vehicle_scheduling", "output");
  ensureDir(outputDir);

  const [{ payload: depotsPayload, source: depotSource }, { payload: vehiclesPayload, source: vehicleSource }] =
    await Promise.all([
      fetchJson({
        url: "http://20.207.122.201/evaluation-service/depots",
        fallbackPath: "data/sample-depots.json",
        logger,
        entityName: "depots"
      }),
      fetchJson({
        url: "http://20.207.122.201/evaluation-service/vehicles",
        fallbackPath: "data/sample-vehicles.json",
        logger,
        entityName: "vehicles"
      })
    ]);

  const { accepted: vehicles, rejected } = sanitizeVehicles(
    vehiclesPayload.vehicles || []
  );

  const results = (depotsPayload.depots || []).map((depot) => {
    logger.info("Optimizing tasks for depot", {
      depotId: depot.ID,
      mechanicHours: depot.MechanicHours
    });
    const solution = solveKnapsack(vehicles, depot.MechanicHours);
    return summarizeDepot(depot, solution.selectedTasks);
  });

  const runSummary = {
    generatedAt: new Date().toISOString(),
    dataSource: {
      depots: depotSource,
      vehicles: vehicleSource
    },
    rejectedVehicleRecords: rejected,
    depotPlans: results
  };

  writeJson(path.join(outputDir, "vehicle_schedule_results.json"), runSummary);
  writeText(
    path.join(outputDir, "vehicle_schedule_results.txt"),
    buildTextReport(results, `${depotSource}/${vehicleSource}`, rejected)
  );
  printJson(runSummary);

  logger.info("Vehicle scheduling execution completed", {
    outputDir,
    depotCount: results.length
  });
}

main().catch((error) => {
  logger.error("Vehicle scheduling execution failed", {
    error: error.message,
    stack: error.stack
  });
  process.exitCode = 1;
});

const { Log } = require("../../../logging_middleware");
const { fetchFromTestServer } = require("../lib/testServerClient");

function sanitizeVehicles(vehicles) {
  const validVehicles = [];
  const rejectedVehicles = [];

  for (const vehicle of vehicles) {
    const isValid =
      typeof vehicle.TaskID === "string" &&
      Number.isInteger(vehicle.Duration) &&
      vehicle.Duration > 0 &&
      Number.isInteger(vehicle.Impact) &&
      vehicle.Impact >= 0;

    if (isValid) {
      validVehicles.push(vehicle);
    } else {
      rejectedVehicles.push(vehicle);
    }
  }

  return { validVehicles, rejectedVehicles };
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
        const candidate = dp[i - 1][hours - task.Duration] + task.Impact;
        if (candidate > dp[i][hours]) {
          dp[i][hours] = candidate;
        }
      }
    }
  }

  const selectedTasks = [];
  let remainingHours = capacity;

  for (let i = itemCount; i > 0; i -= 1) {
    if (dp[i][remainingHours] !== dp[i - 1][remainingHours]) {
      selectedTasks.push(tasks[i - 1]);
      remainingHours -= tasks[i - 1].Duration;
    }
  }

  selectedTasks.reverse();

  return {
    totalImpact: dp[itemCount][capacity],
    selectedTasks
  };
}

async function getVehicleSchedules() {
  await Log("backend", "info", "service", "Starting vehicle schedule computation");

  const [{ payload: depotsPayload, source: depotsSource }, { payload: vehiclesPayload, source: vehiclesSource }] =
    await Promise.all([
      fetchFromTestServer("depots"),
      fetchFromTestServer("vehicles")
    ]);

  const { validVehicles, rejectedVehicles } = sanitizeVehicles(vehiclesPayload.vehicles || []);

  await Log(
    "backend",
    "info",
    "utils",
    `Vehicle validation completed with valid=${validVehicles.length} rejected=${rejectedVehicles.length}`
  );

  const schedules = [];
  for (const depot of depotsPayload.depots || []) {
    await Log(
      "backend",
      "debug",
      "domain",
      `Running optimization for depot=${depot.ID} mechanicHours=${depot.MechanicHours}`
    );
    const solution = solveKnapsack(validVehicles, depot.MechanicHours);
    const totalDuration = solution.selectedTasks.reduce((sum, task) => sum + task.Duration, 0);
    schedules.push({
      depotId: depot.ID,
      mechanicHours: depot.MechanicHours,
      taskCount: solution.selectedTasks.length,
      totalDuration,
      unusedHours: depot.MechanicHours - totalDuration,
      totalImpact: solution.totalImpact,
      selectedTasks: solution.selectedTasks
    });
  }

  await Log("backend", "info", "service", "Vehicle schedule computation completed");

  return {
    generatedAt: new Date().toISOString(),
    source: {
      depots: depotsSource,
      vehicles: vehiclesSource
    },
    rejectedVehicles,
    schedules
  };
}

module.exports = { getVehicleSchedules };

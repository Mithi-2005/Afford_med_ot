const fs = require("fs");
const path = require("path");
const { getVehicleSchedules } = require("../notification_app_be/src/services/vehicleSchedulerService");
const { printJson } = require("../src/lib/output");

async function main() {
  const result = await getVehicleSchedules();
  const outputDir = path.join(process.cwd(), "vehicle_maintence_scheduler", "output");
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(
    path.join(outputDir, "vehicle_schedule_results.json"),
    `${JSON.stringify(result, null, 2)}\n`,
    "utf8"
  );
  printJson(result);
}

main().catch((error) => {
  process.exitCode = 1;
  console.error(error);
});

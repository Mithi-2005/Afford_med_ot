const fs = require("fs");
const path = require("path");
const { getTopNotifications } = require("../src/services/priorityInboxService");
const { printJson } = require("../../src/lib/output");

async function main() {
  const result = await getTopNotifications(10);
  const outputDir = path.join(process.cwd(), "notification_app_be", "output");
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(
    path.join(outputDir, "priority_notifications.json"),
    `${JSON.stringify(result, null, 2)}\n`,
    "utf8"
  );
  printJson(result);
}

main().catch((error) => {
  process.exitCode = 1;
  console.error(error);
});

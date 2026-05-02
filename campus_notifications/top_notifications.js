const path = require("path");
const { AppLogger } = require("../src/lib/logger");
const { fetchJson } = require("../src/lib/apiClient");
const { ensureDir, writeJson, printJson, writeText } = require("../src/lib/output");

const logger = new AppLogger("priority-inbox");
const PRIORITY_WEIGHTS = {
  Placement: 300,
  Result: 200,
  Event: 100
};

class MinHeap {
  constructor(compareFn) {
    this.compare = compareFn;
    this.items = [];
  }

  size() {
    return this.items.length;
  }

  peek() {
    return this.items[0];
  }

  push(item) {
    this.items.push(item);
    this.bubbleUp(this.items.length - 1);
  }

  pop() {
    if (this.items.length === 0) {
      return null;
    }

    const root = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      this.items[0] = last;
      this.bubbleDown(0);
    }
    return root;
  }

  bubbleUp(index) {
    let currentIndex = index;
    while (currentIndex > 0) {
      const parentIndex = Math.floor((currentIndex - 1) / 2);
      if (this.compare(this.items[currentIndex], this.items[parentIndex]) >= 0) {
        break;
      }
      [this.items[currentIndex], this.items[parentIndex]] = [
        this.items[parentIndex],
        this.items[currentIndex]
      ];
      currentIndex = parentIndex;
    }
  }

  bubbleDown(index) {
    let currentIndex = index;
    const length = this.items.length;

    while (true) {
      const left = currentIndex * 2 + 1;
      const right = currentIndex * 2 + 2;
      let smallest = currentIndex;

      if (
        left < length &&
        this.compare(this.items[left], this.items[smallest]) < 0
      ) {
        smallest = left;
      }

      if (
        right < length &&
        this.compare(this.items[right], this.items[smallest]) < 0
      ) {
        smallest = right;
      }

      if (smallest === currentIndex) {
        break;
      }

      [this.items[currentIndex], this.items[smallest]] = [
        this.items[smallest],
        this.items[currentIndex]
      ];
      currentIndex = smallest;
    }
  }
}

function enrichNotification(notification) {
  const timestampMs = new Date(notification.Timestamp.replace(" ", "T") + "Z").getTime();
  const weight = PRIORITY_WEIGHTS[notification.Type] || 0;
  return {
    ...notification,
    priorityWeight: weight,
    timestampMs,
    priorityScore: weight * 10 ** 13 + timestampMs
  };
}

function comparePriority(a, b) {
  if (a.priorityWeight !== b.priorityWeight) {
    return a.priorityWeight - b.priorityWeight;
  }
  return a.timestampMs - b.timestampMs;
}

function topNNotifications(notifications, limit) {
  const heap = new MinHeap(comparePriority);

  for (const notification of notifications) {
    const enriched = enrichNotification(notification);
    logger.info("Evaluating notification for priority inbox", {
      notificationId: enriched.ID,
      type: enriched.Type,
      timestamp: enriched.Timestamp,
      priorityWeight: enriched.priorityWeight
    });

    if (heap.size() < limit) {
      heap.push(enriched);
      continue;
    }

    if (comparePriority(enriched, heap.peek()) > 0) {
      heap.pop();
      heap.push(enriched);
    }
  }

  const topNotifications = [];
  while (heap.size() > 0) {
    topNotifications.push(heap.pop());
  }

  topNotifications.sort((a, b) => comparePriority(b, a));
  return topNotifications;
}

function buildTextReport(notifications, source) {
  const lines = [];
  lines.push("Campus Notifications Priority Inbox");
  lines.push(`Data source: ${source}`);
  lines.push("");
  lines.push("Top 10 unread notifications by priority:");
  lines.push("");

  notifications.forEach((notification, index) => {
    lines.push(
      `${index + 1}. ${notification.Type} | ${notification.Timestamp} | ${notification.Message} | ${notification.ID}`
    );
  });

  return `${lines.join("\n")}\n`;
}

async function main() {
  logger.info("Priority inbox execution started");

  const outputDir = path.join(process.cwd(), "campus_notifications", "output");
  ensureDir(outputDir);

  const { payload, source } = await fetchJson({
    url: "http://20.207.122.201/evaluation-service/notifications",
    fallbackPath: "data/sample-notifications.json",
    logger,
    entityName: "notifications"
  });

  const topNotifications = topNNotifications(payload.notifications || [], 10);

  const runSummary = {
    generatedAt: new Date().toISOString(),
    source,
    topNotifications
  };

  writeJson(path.join(outputDir, "priority_notifications.json"), runSummary);
  writeText(
    path.join(outputDir, "priority_notifications.txt"),
    buildTextReport(topNotifications, source)
  );
  printJson(runSummary);

  logger.info("Priority inbox execution completed", {
    outputDir,
    notificationCount: topNotifications.length
  });
}

main().catch((error) => {
  logger.error("Priority inbox execution failed", {
    error: error.message,
    stack: error.stack
  });
  process.exitCode = 1;
});

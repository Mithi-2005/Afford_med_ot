const { Log } = require("../../../logging_middleware");
const { fetchFromTestServer } = require("../lib/testServerClient");

const WEIGHTS = {
  Placement: 3,
  Result: 2,
  Event: 1
};

class MinHeap {
  constructor(compareFn) {
    this.items = [];
    this.compare = compareFn;
  }

  size() {
    return this.items.length;
  }

  peek() {
    return this.items[0];
  }

  push(value) {
    this.items.push(value);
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
    let current = index;
    while (current > 0) {
      const parent = Math.floor((current - 1) / 2);
      if (this.compare(this.items[current], this.items[parent]) >= 0) {
        break;
      }
      [this.items[current], this.items[parent]] = [this.items[parent], this.items[current]];
      current = parent;
    }
  }

  bubbleDown(index) {
    let current = index;
    while (true) {
      const left = current * 2 + 1;
      const right = current * 2 + 2;
      let smallest = current;

      if (left < this.items.length && this.compare(this.items[left], this.items[smallest]) < 0) {
        smallest = left;
      }
      if (right < this.items.length && this.compare(this.items[right], this.items[smallest]) < 0) {
        smallest = right;
      }
      if (smallest === current) {
        break;
      }
      [this.items[current], this.items[smallest]] = [this.items[smallest], this.items[current]];
      current = smallest;
    }
  }
}

function enrich(notification) {
  const timestampMs = new Date(notification.Timestamp.replace(" ", "T") + "Z").getTime();
  const weight = WEIGHTS[notification.Type] || 0;
  return {
    ...notification,
    priorityWeight: weight,
    timestampMs
  };
}

function comparePriority(a, b) {
  if (a.priorityWeight !== b.priorityWeight) {
    return a.priorityWeight - b.priorityWeight;
  }
  return a.timestampMs - b.timestampMs;
}

function selectTopNotifications(notifications, limit) {
  const heap = new MinHeap(comparePriority);

  for (const notification of notifications) {
    const enriched = enrich(notification);
    if (heap.size() < limit) {
      heap.push(enriched);
      continue;
    }

    if (comparePriority(enriched, heap.peek()) > 0) {
      heap.pop();
      heap.push(enriched);
    }
  }

  const top = [];
  while (heap.size() > 0) {
    top.push(heap.pop());
  }

  top.sort((a, b) => comparePriority(b, a));
  return top;
}

async function getTopNotifications(limit) {
  await Log("backend", "info", "service", `Starting priority inbox evaluation for limit=${limit}`);
  const { payload, source } = await fetchFromTestServer("notifications");
  const topNotifications = selectTopNotifications(payload.notifications || [], limit);
  await Log("backend", "info", "service", `Priority inbox evaluation completed with count=${topNotifications.length}`);
  return {
    generatedAt: new Date().toISOString(),
    source,
    limit,
    notifications: topNotifications
  };
}

module.exports = { getTopNotifications };

# Stage 1

## Core Actions

The campus notification platform should support the following core actions:

1. Create a notification template or direct notification for one or many students.
2. Fetch a student's notifications with filters such as unread-only, type, pagination and cursor.
3. Mark one notification as read.
4. Mark many notifications as read.
5. Fetch unread counts for badge rendering.
6. Deliver real-time notifications to connected clients.
7. Retry or inspect delivery attempts for operational support.

## REST API Design

### 1. Create notification campaign

`POST /api/v1/notifications`

Headers:

```http
Authorization: Bearer <token>
Content-Type: application/json
Idempotency-Key: 55be0f4b-6c42-4b02-b3a5-a8834b7b5bb1
X-Request-ID: 3f1f31ab-6210-4572-b801-6771782c2245
```

Request:

```json
{
  "title": "Placement drive open",
  "message": "CSX Corporation has opened applications.",
  "type": "Placement",
  "priority": "high",
  "deliveryChannels": ["in_app", "email"],
  "recipientMode": "selected_students",
  "studentIds": [1042, 1043, 2044],
  "metadata": {
    "company": "CSX Corporation",
    "ctaUrl": "/placements/csx-corporation"
  },
  "scheduledAt": null
}
```

Response `202 Accepted`:

```json
{
  "notificationBatchId": "f9f7f6b7-6a18-4bf8-9e6f-93f45750b33d",
  "status": "queued",
  "recipientCount": 3,
  "createdAt": "2026-05-02T05:00:00Z"
}
```

### 2. List notifications for a student

`GET /api/v1/students/{studentId}/notifications?unreadOnly=true&type=Placement&limit=20&cursor=eyJjcmVhdGVkQXQiOiIyMDI2LTA1LTAyVDA1OjAwOjAwWiIsImlkIjoiYWJjIn0=`

Headers:

```http
Authorization: Bearer <token>
Accept: application/json
X-Request-ID: e9aa4e4c-1ab0-4c28-b929-7181d3e2c522
```

Response `200 OK`:

```json
{
  "data": [
    {
      "id": "b283218f-ea5a-4b7c-93a9-1f2f240d64b0",
      "studentId": 1042,
      "type": "Placement",
      "title": "Placement drive open",
      "message": "CSX Corporation has opened applications.",
      "isRead": false,
      "priority": "high",
      "createdAt": "2026-05-02T05:00:00Z",
      "readAt": null,
      "metadata": {
        "company": "CSX Corporation",
        "ctaUrl": "/placements/csx-corporation"
      }
    }
  ],
  "page": {
    "nextCursor": "eyJjcmVhdGVkQXQiOiIyMDI2LTA1LTAxVDA0OjU5OjAwWiIsImlkIjoiZGVmIn0=",
    "limit": 20
  }
}
```

### 3. Fetch unread count

`GET /api/v1/students/{studentId}/notifications/unread-count`

Response `200 OK`:

```json
{
  "studentId": 1042,
  "unreadCount": 18,
  "updatedAt": "2026-05-02T05:00:00Z"
}
```

### 4. Mark one notification as read

`PATCH /api/v1/students/{studentId}/notifications/{notificationId}`

Request:

```json
{
  "isRead": true
}
```

Response `200 OK`:

```json
{
  "id": "b283218f-ea5a-4b7c-93a9-1f2f240d64b0",
  "studentId": 1042,
  "isRead": true,
  "readAt": "2026-05-02T05:01:00Z"
}
```

### 5. Mark many notifications as read

`POST /api/v1/students/{studentId}/notifications/mark-read`

Request:

```json
{
  "notificationIds": [
    "b283218f-ea5a-4b7c-93a9-1f2f240d64b0",
    "d146095a-0d86-4a34-9e69-3900a14576bc"
  ]
}
```

Response `200 OK`:

```json
{
  "studentId": 1042,
  "updatedCount": 2,
  "readAt": "2026-05-02T05:02:00Z"
}
```

### 6. Delivery status for operations

`GET /api/v1/notification-batches/{notificationBatchId}`

Response `200 OK`:

```json
{
  "notificationBatchId": "f9f7f6b7-6a18-4bf8-9e6f-93f45750b33d",
  "status": "processing",
  "recipientCount": 50000,
  "deliveredInAppCount": 40000,
  "emailedCount": 39800,
  "failedCount": 200,
  "createdAt": "2026-05-02T05:00:00Z"
}
```

## JSON Shape Conventions

- Use snake-case or camel-case consistently across the service. I would keep JSON in camelCase because the frontend usually consumes it directly.
- Use UUIDs for notification IDs and batch IDs.
- Use ISO-8601 UTC timestamps.
- Use explicit enums for `type`, `priority`, `status` and `deliveryChannels`.
- Use cursor pagination instead of offset pagination for large notification lists.

## Real-Time Notification Mechanism

I would use WebSockets for in-app real-time notifications:

1. Client connects to `GET /api/v1/realtime` and upgrades to WebSocket after authentication.
2. Server maps `studentId -> active socket connections`.
3. When a notification is created, an event is published to a broker topic and the realtime gateway pushes the notification to every active socket for that student.
4. If the student is offline, the notification remains available through the normal fetch API and unread count API.

Example event payload:

```json
{
  "event": "notification.created",
  "data": {
    "id": "b283218f-ea5a-4b7c-93a9-1f2f240d64b0",
    "studentId": 1042,
    "type": "Placement",
    "title": "Placement drive open",
    "message": "CSX Corporation has opened applications.",
    "createdAt": "2026-05-02T05:00:00Z"
  }
}
```

# Stage 2

## Recommended Persistent Storage

I suggest PostgreSQL.

Why PostgreSQL:

1. The access patterns are highly relational: students, notifications, recipient mappings, delivery attempts and unread state.
2. Strong consistency matters for read/unread state and delivery tracking.
3. PostgreSQL supports JSONB for flexible metadata without losing relational structure.
4. It supports partial indexes, partitioning and mature query planning, which become useful as notification volume grows.

## Schema

```sql
CREATE TYPE notification_type AS ENUM ('Event', 'Result', 'Placement');
CREATE TYPE delivery_channel AS ENUM ('in_app', 'email');
CREATE TYPE delivery_status AS ENUM ('queued', 'sent', 'failed');

CREATE TABLE students (
    id BIGINT PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    full_name VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notification_batches (
    id UUID PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    type notification_type NOT NULL,
    priority VARCHAR(32) NOT NULL,
    recipient_mode VARCHAR(32) NOT NULL,
    created_by BIGINT NOT NULL,
    idempotency_key UUID NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
    id UUID PRIMARY KEY,
    batch_id UUID NOT NULL REFERENCES notification_batches(id),
    student_id BIGINT NOT NULL REFERENCES students(id),
    type notification_type NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    read_at TIMESTAMPTZ NULL
);

CREATE TABLE notification_deliveries (
    id BIGSERIAL PRIMARY KEY,
    notification_id UUID NOT NULL REFERENCES notifications(id),
    channel delivery_channel NOT NULL,
    status delivery_status NOT NULL,
    provider_message_id VARCHAR(255) NULL,
    failure_reason TEXT NULL,
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(notification_id, channel)
);
```

## Queries Based On Stage 1 APIs

Create notifications would write a batch row plus one notification row per student:

```sql
INSERT INTO notification_batches (
    id, title, message, type, priority, recipient_mode, created_by, idempotency_key
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8
);
```

```sql
INSERT INTO notifications (
    id, batch_id, student_id, type, title, message, metadata
)
SELECT gen_random_uuid(), $1, student_id, $2, $3, $4, $5::jsonb
FROM UNNEST($6::bigint[]) AS student_id;
```

Fetch notifications:

```sql
SELECT id, student_id, type, title, message, metadata, is_read, created_at, read_at
FROM notifications
WHERE student_id = $1
  AND ($2::boolean IS FALSE OR is_read = FALSE)
  AND ($3::notification_type IS NULL OR type = $3)
  AND (($4::timestamptz IS NULL AND $5::uuid IS NULL) OR (created_at, id) < ($4, $5))
ORDER BY created_at DESC, id DESC
LIMIT $6;
```

Unread count:

```sql
SELECT COUNT(*) AS unread_count
FROM notifications
WHERE student_id = $1 AND is_read = FALSE;
```

Mark one as read:

```sql
UPDATE notifications
SET is_read = TRUE,
    read_at = NOW()
WHERE id = $1
  AND student_id = $2
  AND is_read = FALSE;
```

Mark many as read:

```sql
UPDATE notifications
SET is_read = TRUE,
    read_at = NOW()
WHERE student_id = $1
  AND id = ANY($2::uuid[])
  AND is_read = FALSE;
```

## Growth Problems And Mitigations

As volume increases, the main problems will be:

1. Slow unread-list queries because each student accumulates a large history.
2. Heavy write spikes during mass campaigns.
3. Large indexes and table bloat.
4. Higher latency for unread counts and sorting.

Mitigations:

1. Add targeted composite and partial indexes.
2. Partition `notifications` by time, such as monthly partitions.
3. Use background workers and message queues for mass fan-out.
4. Archive old read notifications into colder storage if product requirements allow.
5. Cache unread counts or maintain a per-student unread counter table updated transactionally.

# Stage 3

## Is The Query Accurate?

The query is logically accurate if unread notifications are stored directly in the `notifications` table and `studentID` plus `isRead` belong to that table.

```sql
SELECT * FROM notifications
WHERE studentID = 1042 AND isRead = false
ORDER BY createdAt DESC;
```

It is still not ideal:

1. `SELECT *` fetches more columns than the API usually needs.
2. At 5,000,000 rows, filtering and sorting can be expensive without the right index.
3. The column names are inconsistent with the schema I proposed. I would standardize on `student_id`, `is_read`, `created_at`.

## Why It Is Slow

Without a suitable composite index, PostgreSQL may scan many rows for the student and then sort the unread subset. That means:

1. High I/O cost from scanning a large table or a weak index.
2. Additional sort cost for `ORDER BY createdAt DESC`.

## What To Change

Use a partial composite index for the exact access pattern:

```sql
CREATE INDEX idx_notifications_student_unread_created
ON notifications (student_id, created_at DESC, id DESC)
WHERE is_read = FALSE;
```

Then use:

```sql
SELECT id, type, title, message, metadata, created_at
FROM notifications
WHERE student_id = 1042
  AND is_read = FALSE
ORDER BY created_at DESC, id DESC
LIMIT 50;
```

Likely computation cost:

1. Without index: close to `O(N)` scan plus sort overhead on matching rows.
2. With the partial composite index: roughly `O(log N + K)` where `K` is the number of rows returned, because the planner can seek directly into the unread slice for that student and stream rows in order.

## Should We Add Indexes On Every Column?

No. That advice is not effective.

Why:

1. Every extra index makes inserts and updates slower because each write has to maintain more index structures.
2. Extra indexes consume memory and disk.
3. Single-column indexes do not always help multi-condition plus ordered queries.
4. The best index is shaped around real query patterns, not every column independently.

## Students Who Got A Placement Notification In The Last 7 Days

If one row exists per student-notification:

```sql
SELECT DISTINCT student_id
FROM notifications
WHERE type = 'Placement'
  AND created_at >= NOW() - INTERVAL '7 days';
```

If the column is explicitly named `notificationType`:

```sql
SELECT DISTINCT studentID
FROM notifications
WHERE notificationType = 'Placement'
  AND createdAt >= NOW() - INTERVAL '7 days';
```

# Stage 4

## Suggested Solution

The main issue is that every page load triggers a database read. I would reduce direct database pressure through a combination of push, caching and smarter read patterns.

### Strategy 1: Real-time push plus incremental sync

1. Load recent notifications once on first open.
2. After that, push new notifications over WebSocket.
3. On refresh, call a delta endpoint such as `GET /notifications?since=<lastSeenTimestamp>` instead of fetching the whole list.

Tradeoff:

1. Better user experience and lower repeated reads.
2. More operational complexity because we now run persistent connections and a realtime gateway.

### Strategy 2: Redis cache for hot reads

1. Cache unread counts per student.
2. Cache the first page of unread notifications or most recent notifications.
3. Invalidate or update cache on notification creation and mark-read operations.

Tradeoff:

1. Much lower latency and lower database QPS.
2. Added cache invalidation complexity and potential staleness if updates are not designed carefully.

### Strategy 3: Cursor pagination and API limits

1. Never fetch full history on each page load.
2. Cap page size such as 20 or 50 items.
3. Use `nextCursor` for older pages.

Tradeoff:

1. Cheap and easy improvement.
2. Does not solve repeated first-page traffic by itself.

### Strategy 4: Precomputed unread counters

1. Maintain a `student_notification_counters` table or Redis key for unread counts.
2. Increment on create, decrement on read.

Tradeoff:

1. Badge counts become very fast.
2. Requires careful consistency handling, especially with retries and duplicate processing.

### Strategy 5: Read replicas

1. Route heavy read traffic to replicas.
2. Keep writes on the primary.

Tradeoff:

1. Reduces primary pressure.
2. Replica lag can temporarily show stale reads, so counts and read state may briefly differ.

# Stage 5

## Shortcomings In The Proposed Pseudocode

The original loop is slow, fragile and hard to recover:

1. It is fully sequential, so 50,000 students means very high end-to-end latency.
2. A transient email failure midway leaves the system in a partially completed state.
3. There is no idempotency, retry policy, dead-letter handling or status tracking.
4. The app push and email side effects are tightly coupled to the request loop.
5. If the process crashes, we do not know exactly which students were completed and which were not.

## If `send_email` Failed For 200 Students Midway

We should not restart the entire campaign blindly. Instead:

1. Persist delivery state per student and per channel.
2. Retry only the failed email jobs.
3. Put permanently failing jobs into a dead-letter queue for later inspection.

## Reliable And Fast Redesign

I would separate command acceptance from fan-out execution:

1. API writes the campaign metadata and notification rows.
2. API publishes jobs to a queue.
3. Worker pool sends email in parallel with rate limiting and retries.
4. Realtime/in-app delivery is handled independently.
5. Delivery outcomes are stored per channel.

Saving to DB and sending email should not happen as one single synchronous action inside the request path. The database write is the source of truth; email is an external side effect that should be asynchronous and retryable. A practical way to keep them coordinated is the transactional outbox pattern.

## Revised Pseudocode

```text
function create_notification_campaign(student_ids, message, type):
    batch_id = uuid()

    begin_transaction()
        insert notification_batch(batch_id, message, type, status="queued")
        for student_id in student_ids:
            notification_id = uuid()
            insert notification(notification_id, batch_id, student_id, message, type, is_read=false)
            insert outbox_event(
                event_id=uuid(),
                aggregate_type="notification",
                aggregate_id=notification_id,
                event_type="notification.created",
                payload={ notification_id, student_id, message, type }
            )
    commit_transaction()

    return { batch_id, status: "queued" }

worker dispatch_outbox_events():
    while true:
        events = fetch_unpublished_outbox_events(limit=500)
        for event in events:
            publish_to_queue("in_app_notifications", event.payload)
            publish_to_queue("email_notifications", event.payload)
            mark_outbox_event_published(event.event_id)

worker process_in_app_notifications():
    while true:
        job = dequeue("in_app_notifications")
        push_to_app(job.student_id, job.message)
        upsert_delivery_status(job.notification_id, "in_app", "sent")

worker process_email_notifications():
    while true:
        job = dequeue("email_notifications")
        try:
            send_email(job.student_id, job.message)
            upsert_delivery_status(job.notification_id, "email", "sent")
        catch transient_error:
            retry_with_backoff(job)
        catch permanent_error:
            upsert_delivery_status(job.notification_id, "email", "failed")
            move_to_dead_letter_queue(job)
```

# Stage 6

## NodeJS Implementation Approach

The code is implemented in `campus_notifications/top_notifications.js` as a runnable NodeJS program.

Approach:

1. Fetch notifications from the provided API when `AFFORDMED_AUTH_TOKEN` is available.
2. Fall back to the sample payload in this repository when auth is not available locally.
3. Assign type weights: Placement > Result > Event.
4. Break ties using recency.
5. Maintain the top 10 with a min-heap, which gives `O(log 10)` update cost per new notification and effectively constant memory for the top set.

## Efficient Maintenance For New Notifications

When a new notification arrives:

1. Compute its priority key from weight and timestamp.
2. Compare it with the smallest element currently in the heap of size 10.
3. If it outranks the smallest item, replace that item.
4. Otherwise discard it.

This means ongoing maintenance is `O(log 10)` per insert, which is effectively `O(1)` for a fixed top 10.

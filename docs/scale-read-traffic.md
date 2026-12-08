# Scaling read-heavy traffic

This project uses Cloudflare Workers, D1, and R2. Workers can scale request execution across locations, but that does not make one D1 database horizontally writable: each D1 database processes queries serially. A count of 100,000 online users is not a capacity target by itself; estimate peak dynamic requests per second and queries per request.

## Changes in this first scaling pass

- Session validation still checks the signed token, current user, revocation, and expiry in D1. It no longer issues a D1 `UPDATE` for every authenticated request. `auth_sessions.last_seen_at` is set at session creation and rotation, so treat it as a coarse authentication/refresh timestamp, not an idle-session or last-activity signal.
- Worker-first routing is limited to APIs, protected Intern/Instructor pages, and authentication forms. Other matching static assets are served asset-first and Cloudflare caches them automatically. Private HTML and API responses remain `private, no-store` / `no-store`; do not put authenticated pages, API data, or files in a shared cache.
- Authenticated attendance, correction, file-upload-intent, and classroom-join limits are keyed by user ID rather than source IP, so users behind one campus NAT do not consume one another's action quota. Unauthenticated auth endpoints retain IP-based limits.
- Weekly report generation and auto-submit remain bounded, scheduled D1 workers. Their code is separated from the request-facing report service, but this does not add worker parallelism or prove queue capacity; monitor backlog and test deadline bursts in staging.

## D1 read replication: enable only with application support

Read replication can add read capacity, but enabling it on a database alone does not move this application's reads. The application must use D1's Sessions API (`withSession`) for selected requests. Session validation, membership/ownership authorization, attendance decisions, and mutations must continue to use a current primary read. Only explicitly stale-tolerant projections should be routed to replicas, after primary authorization and with a documented freshness policy.

This repository now uses `first-primary` sessions for Intern and Instructor announcement lists and Intern and Instructor requirement lists. Each request checks the session first; each list service then checks current membership or classroom access on the primary before reading the projection through the same sequentially consistent session. Other endpoints, including attendance and file authorization, remain on the existing primary path.

Before enabling it:

1. Verify that every read after a write sees the write, and that role, membership, classroom assignment, and file revocation changes cannot expose stale private data.
2. Enable **D1 → database → Settings → Enable Read Replication** for staging, then verify replica routing and lag in D1 query metadata. Repeat for production only after a successful staging test. D1 replication is configured on the Cloudflare database, not in this repository's Wrangler config.
3. Keep security-sensitive reads and writes on the primary. Do not send a stale replica bookmark from the browser as authorization evidence.

Official references: [D1 read replication and Sessions API](https://developers.cloudflare.com/d1/best-practices/read-replication/), [D1 limits and throughput](https://developers.cloudflare.com/d1/platform/limits/), and [Workers static assets](https://developers.cloudflare.com/workers/static-assets/).

## Capacity validation

For each critical request path, estimate:

`peak D1 queries/second = dynamic requests/second × D1 queries per request`

Measure query duration, rows read/written, p95/p99 latency, Worker errors, D1 overloads, and replica lag using a staging dataset representative of production. Start with low traffic and increase in controlled steps; stop on elevated errors or latency. Do not run capacity tests against production or shared customer data. A successful build or deployment dry run does not demonstrate capacity.

Example: 100,000 users each making one dynamic request every 30 seconds implies about 3,333 requests/second before page fan-out. If each request performs two D1 queries, that is about 6,666 D1 queries/second. Measure actual navigation and polling behavior rather than assuming this example matches the product.

No Cloudflare account settings, resource sizing, or production load tests are changed by this repository update.

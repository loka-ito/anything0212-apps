import { beforeEach, describe, expect, it, vi } from "vitest";

const sqlMock = vi.fn();
const releaseRunReservationMock = vi.fn();
const processApifyIngestInternalMock = vi.fn();

vi.mock("@/app/api/utils/sql", () => ({ default: sqlMock }));
vi.mock("@/app/api/history/billing/runReservation", () => ({
  releaseRunReservation: releaseRunReservationMock,
}));
vi.mock("@/app/api/cron/process-apify-ingest/route.js", () => ({
  processApifyIngestInternal: processApifyIngestInternalMock,
}));
vi.mock("@/app/api/utils/opsLogger", () => ({
  logInfo: vi.fn(),
  logWarn: vi.fn(),
  logError: vi.fn(),
}));

describe("POST /api/apify/webhook (idempotency)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    process.env.APIFY_WEBHOOK_SECRET = "whsec-test";
  });

  it("terminal status の run は noop で処理を再実行しない", async () => {
    sqlMock.mockResolvedValue([
      {
        id: 100,
        workspace_id: 3,
        status: "saved",
        apify_run_id: "actor-run-1",
        job_payload: {},
      },
    ]);

    const { POST } = await import("../apify/webhook/route.js");
    const req = new Request("http://localhost/api/apify/webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-ulka-webhook-secret": "whsec-test",
      },
      body: JSON.stringify({
        runId: 100,
        actorRunId: "actor-run-1",
        eventType: "ACTOR.RUN.SUCCEEDED",
        resource: {
          status: "SUCCEEDED",
          defaultDatasetId: "ds-1",
        },
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json?.success).toBe(true);
    expect(json?.noop).toBe(true);
    expect(json?.status).toBe("saved");
    expect(processApifyIngestInternalMock).not.toHaveBeenCalled();
    expect(releaseRunReservationMock).not.toHaveBeenCalled();
  });
});

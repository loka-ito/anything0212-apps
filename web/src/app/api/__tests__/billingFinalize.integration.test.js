import { beforeEach, describe, expect, it, vi } from "vitest";

const sqlMock = vi.fn();
const getSubscriptionStatusMock = vi.fn();
const getBillingModeMock = vi.fn();
const ensureCreditsFreshMock = vi.fn();
const getPocketBalancesMock = vi.fn();
const filterPocketsByModeMock = vi.fn();
const calculateTotalAvailableMock = vi.fn();
const allocateFromPocketsMock = vi.fn();
const getRunReservationMock = vi.fn();
const releaseRunReservationMock = vi.fn();
const rebuildWorkspaceCreditBalancesMock = vi.fn();

vi.mock("@/app/api/utils/sql", () => ({ default: sqlMock }));
vi.mock("../history/billing/subscriptionUtils.js", () => ({
  getSubscriptionStatus: getSubscriptionStatusMock,
  getBillingMode: getBillingModeMock,
}));
vi.mock("../history/billing/balanceValidation.js", () => ({
  ensureCreditsFresh: ensureCreditsFreshMock,
}));
vi.mock("../history/billing/pocketAllocation.js", () => ({
  getPocketBalances: getPocketBalancesMock,
  filterPocketsByMode: filterPocketsByModeMock,
  calculateTotalAvailable: calculateTotalAvailableMock,
  allocateFromPockets: allocateFromPocketsMock,
}));
vi.mock("../history/billing/runReservation.js", () => ({
  getRunReservation: getRunReservationMock,
  releaseRunReservation: releaseRunReservationMock,
}));
vi.mock("@/app/api/utils/creditsPockets", () => ({
  rebuildWorkspaceCreditBalances: rebuildWorkspaceCreditBalancesMock,
}));
vi.mock("@/app/api/utils/opsLogger", () => ({
  logInfo: vi.fn(),
  logWarn: vi.fn(),
  logError: vi.fn(),
}));

describe("executeFinalizeQuery (billing finalize)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();

    getSubscriptionStatusMock.mockResolvedValue({
      subscriptionStatus: "active",
      planCode: "pro",
      currentPeriodEnd: new Date(Date.now() + 3600_000).toISOString(),
    });
    getBillingModeMock.mockReturnValue({
      isInternal: false,
      isTrialing: false,
      isActive: true,
      periodExpired: false,
    });
    ensureCreditsFreshMock.mockResolvedValue(undefined);
    getPocketBalancesMock.mockResolvedValue([
      {
        pocket: "monthly",
        periodStart: new Date("2026-02-01T00:00:00.000Z"),
        periodEnd: new Date("2026-02-28T23:59:59.000Z"),
        credits: 100,
      },
    ]);
    filterPocketsByModeMock.mockImplementation((rows) => rows);
    calculateTotalAvailableMock.mockReturnValue(100);
    allocateFromPocketsMock.mockReturnValue([
      {
        pocket: "monthly",
        period_start: "2026-02-01T00:00:00.000Z",
        period_end: "2026-02-28T23:59:59.000Z",
        amount: -10,
      },
    ]);
    getRunReservationMock.mockResolvedValue(null);
    releaseRunReservationMock.mockResolvedValue({ released: false });
    rebuildWorkspaceCreditBalancesMock.mockResolvedValue(undefined);
  });

  it("credit_event が既存でも finalize を完了できる（idempotent）", async () => {
    sqlMock.mockImplementation(async (query) => {
      if (query.includes("FROM content_sources")) {
        return [{ quantity: 5 }];
      }
      if (query.includes("FROM credit_rates")) {
        return [{ rate_id: 10, credits_per_unit: 2 }];
      }
      if (query.includes("INSERT INTO credit_events")) {
        // DO NOTHING branch (already billed)
        return [];
      }
      if (query.includes("UPDATE search_runs sr")) {
        return [{ id: 136 }];
      }
      return [];
    });

    const { executeFinalizeQuery } = await import(
      "../history/finalization/finalizeQuery.js"
    );

    const out = await executeFinalizeQuery({
      runId: 136,
      workspaceId: 3,
      platformKey: "instagram",
      unit: "post",
      eventType: "search_run_posts_billed",
      normalizedBillingScope: "posts",
    });

    expect(out.runId).toBe(136);
    expect(out.billingScope).toBe("posts");
    expect(out.quantity).toBe(5);
    expect(out.creditsConsumedAbs).toBe(10);
    expect(out.hasCreditEvent).toBe(true);
    expect(out.insertedCreditEvent).toBe(false);
    expect(rebuildWorkspaceCreditBalancesMock).toHaveBeenCalled();
  });
});

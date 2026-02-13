import { beforeEach, describe, expect, it, vi } from "vitest";

const sqlMock = vi.fn();
const requireWorkspaceContextMock = vi.fn();

vi.mock("@/app/api/utils/sql", () => ({ default: sqlMock }));
vi.mock("@/app/api/utils/workspaceGuard", () => ({
  requireWorkspaceContext: requireWorkspaceContextMock,
}));
vi.mock("@/app/api/utils/opsLogger", () => ({
  logInfo: vi.fn(),
  logWarn: vi.fn(),
  logError: vi.fn(),
}));

describe("PATCH /api/workspaces/members/[userId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    requireWorkspaceContextMock.mockResolvedValue({
      ok: true,
      workspaceId: 3,
      role: "owner",
      userId: "1",
    });
  });

  it("member を owner に変更できる", async () => {
    sqlMock.mockImplementation(async (query) => {
      if (
        query.includes("SELECT role") &&
        query.includes("workspace_members")
      ) {
        return [{ role: "member" }];
      }
      if (query.includes("UPDATE workspace_members")) {
        return [{ workspace_id: 3, user_id: "2", role: "owner" }];
      }
      return [];
    });

    const { PATCH } = await import("../workspaces/members/[userId]/route.js");
    const req = new Request("http://localhost/api/workspaces/members/2", {
      method: "PATCH",
      headers: { "content-type": "application/json", "x-workspace-id": "3" },
      body: JSON.stringify({ role: "owner" }),
    });

    const res = await PATCH(req, { params: { userId: "2" } });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json?.success).toBe(true);
    expect(json?.data?.member?.role).toBe("owner");
    expect(json?.data?.member?.workspaceId).toBe(3);
  });
});

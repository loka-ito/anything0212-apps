import { beforeEach, describe, expect, it, vi } from "vitest";

const sqlMock = vi.fn();
sqlMock.transaction = vi.fn(async (fn) => {
  const txn = (query, params) => sqlMock(query, params);
  const out = await fn(txn);
  if (Array.isArray(out)) {
    await Promise.all(out);
  }
  return out;
});

const authMock = vi.fn();

vi.mock("@/app/api/utils/sql", () => ({ default: sqlMock }));
vi.mock("@/auth", () => ({ auth: authMock }));
vi.mock("@/app/api/utils/opsLogger", () => ({
  logInfo: vi.fn(),
  logWarn: vi.fn(),
  logError: vi.fn(),
}));

describe("POST /api/workspaces/invites/accept", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    authMock.mockResolvedValue({
      user: { id: "7", email: "invitee@example.com" },
    });
  });

  it("招待受諾に成功する（email-bound invite）", async () => {
    sqlMock.mockImplementation(async (query) => {
      if (query.includes("FROM workspace_invites")) {
        return [
          {
            id: 11,
            workspace_id: 3,
            role: "member",
            token: "tok-1",
            invitee_email: "invitee@example.com",
            expires_at: null,
            accepted_at: null,
            accepted_by_user_id: null,
          },
        ];
      }
      if (query.includes("INSERT INTO workspace_members")) {
        return [];
      }
      if (query.includes("UPDATE workspace_invites")) {
        return [];
      }
      if (query.includes("FROM workspaces")) {
        return [{ id: 3, name: "Personal", system_key: null }];
      }
      return [];
    });

    const { POST } = await import("../workspaces/invites/accept/route.js");
    const req = new Request("http://localhost/api/workspaces/invites/accept", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "tok-1" }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json?.success).toBe(true);
    expect(json?.data?.membership?.workspaceId).toBe(3);
    expect(json?.data?.membership?.role).toBe("member");
    expect(sqlMock.transaction).toHaveBeenCalledTimes(1);
  });
});

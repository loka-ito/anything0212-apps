"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetchJson, getStoredWorkspaceId } from "@/utils/apiFetch";
import useUser from "@/utils/useUser";
import { HeaderBar } from "@/components/HeaderBar";
import { showConfirmDialog } from "@/utils/showConfirmDialog";

function DismissibleNotice({ tone = "success", children, onClose }) {
  const toneClass =
    tone === "error"
      ? "text-[#991B1B] bg-[#FEE2E2] border-[#FCA5A5]"
      : tone === "warning"
        ? "text-[#92400E] bg-[#FEF3C7] border-[#FCD34D]"
        : "text-[#065F46] bg-[#D1FAE5] border-[#6EE7B7]";

  return (
    <div
      className={`flex items-start justify-between gap-3 text-sm border px-3 py-2 rounded ${toneClass}`}
    >
      <div className="min-w-0">{children}</div>
      <button
        type="button"
        onClick={onClose}
        aria-label="閉じる"
        className="shrink-0 rounded px-1 leading-none opacity-80 hover:opacity-100"
      >
        ×
      </button>
    </div>
  );
}

async function fetchMembers({ workspaceId }) {
  try {
    const json = await apiFetchJson(
      `/api/workspaces/${workspaceId}/members/list`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      },
    );

    return { authStatus: 200, payload: json };
  } catch (error) {
    // Handle auth-specific status codes
    if (error.httpStatus === 401) return { authStatus: 401 };
    if (error.httpStatus === 403) return { authStatus: 403 };

    // Re-throw other errors to be handled by React Query
    throw error;
  }
}

async function createInvite({ workspaceId, role, inviteeEmail }) {
  const json = await apiFetchJson(`/api/workspaces/${workspaceId}/invites`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role, inviteeEmail: inviteeEmail || null }),
  });

  return json.data;
}

async function updateMemberRole({ userId, role }) {
  const json = await apiFetchJson(
    `/api/workspaces/members/${encodeURIComponent(userId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    },
  );

  return json.data;
}

async function resendInvite({ workspaceId, inviteId }) {
  const json = await apiFetchJson(
    `/api/workspaces/${workspaceId}/invites/resend`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inviteId }),
    },
  );

  return json.data;
}

async function revokeInvite({ workspaceId, inviteId }) {
  const json = await apiFetchJson(
    `/api/workspaces/${workspaceId}/invites/revoke`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inviteId }),
    },
  );

  return json.data;
}

async function removeMember({ workspaceId, userId }) {
  const json = await apiFetchJson(
    `/api/workspaces/${workspaceId}/members/remove`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    },
  );

  return json.data;
}

export default function SettingsMembersPage() {
  // NOTE: Sidebar + main left padding are provided by AppShell (root layout).
  const { data: currentUser } = useUser();
  const queryClient = useQueryClient();

  const [workspaceId, setWorkspaceId] = useState(null);

  const [inviteRole, setInviteRole] = useState("member");
  const [inviteeEmail, setInviteeEmail] = useState("");
  const [localError, setLocalError] = useState(null);
  const [localSuccess, setLocalSuccess] = useState(null);
  const [isPageErrorDismissed, setIsPageErrorDismissed] = useState(false);

  useEffect(() => {
    setWorkspaceId(getStoredWorkspaceId());
  }, []);

  const queryKey = useMemo(
    () => ["settings-members", workspaceId || "none"],
    [workspaceId],
  );

  const membersQuery = useQuery({
    queryKey,
    queryFn: () => fetchMembers({ workspaceId }),
    refetchOnWindowFocus: false,
    enabled: Boolean(workspaceId),
  });

  const data = membersQuery.data?.payload?.data;
  const members = Array.isArray(data?.members) ? data.members : [];
  const activeMembers = members.filter((m) => m?.type !== "invited");
  const ownerCount = activeMembers.filter((m) => m?.role === "owner").length;
  const pageError = membersQuery.error ? membersQuery.error?.message : null;
  const visiblePageError = pageError && !isPageErrorDismissed;

  useEffect(() => {
    if (pageError) {
      setIsPageErrorDismissed(false);
    }
  }, [pageError, membersQuery.errorUpdatedAt]);

  const authStatus = membersQuery.data?.authStatus || 200;

  const callbackUrl = useMemo(() => {
    if (typeof window === "undefined") return "/settings/members";
    return `${window.location.pathname}${window.location.search || ""}`;
  }, []);

  const signinHref = useMemo(() => {
    const encoded = encodeURIComponent(callbackUrl);
    return `/account/signin?callbackUrl=${encoded}`;
  }, [callbackUrl]);

  const inviteMutation = useMutation({
    mutationFn: createInvite,
    onSuccess: (data, variables) => {
      const attemptedEmail = Boolean(variables?.inviteeEmail);
      if (attemptedEmail) {
        const sentRaw = data?.emailSent;
        const sent = typeof sentRaw === "boolean" ? sentRaw : null;

        if (sent === false) {
          const msg = data?.emailError?.message;
          const message =
            typeof msg === "string" && msg ? msg : "メール送信に失敗しました";
          setLocalSuccess(null);
          setLocalError(`招待メールの送信に失敗しました: ${message}`);
        } else {
          setLocalError(null);
          setLocalSuccess("招待メールを送信しました");
        }
      } else {
        setLocalSuccess(null);
        setLocalError("招待先メールを入力してください");
      }

      queryClient.invalidateQueries({ queryKey });
    },
    onError: (e) => {
      console.error(e);
      setLocalSuccess(null);
      setLocalError(e?.message || "招待メールの送信に失敗しました");
    },
  });

  const inviteButtonLabel = useMemo(() => {
    if (inviteMutation.isPending) return "送信中...";
    return "招待メールを送信";
  }, [inviteMutation.isPending]);

  const updateRoleMutation = useMutation({
    mutationFn: updateMemberRole,
    onMutate: async ({ userId, role }) => {
      setLocalError(null);
      await queryClient.cancelQueries({ queryKey });

      const prev = queryClient.getQueryData(queryKey);

      queryClient.setQueryData(queryKey, (old) => {
        const oldPayload = old?.payload;
        const oldData = oldPayload?.data;
        const oldMembers = Array.isArray(oldData?.members)
          ? oldData.members
          : [];

        const nextMembers = oldMembers.map((m) => {
          const same = String(m?.userId) === String(userId);
          if (!same) return m;
          return { ...m, role };
        });

        return {
          ...old,
          payload: {
            ...oldPayload,
            data: {
              ...oldData,
              members: nextMembers,
            },
          },
        };
      });

      return { prev };
    },
    onError: (e, _vars, ctx) => {
      console.error(e);
      setLocalError(e?.message || "権限の変更に失敗しました");
      if (ctx?.prev) {
        queryClient.setQueryData(queryKey, ctx.prev);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const resendMutation = useMutation({
    mutationFn: resendInvite,
    onSuccess: (data) => {
      const emailSentRaw = data?.emailSent;
      if (emailSentRaw === true) {
        setLocalSuccess("招待メールを再送しました");
        setLocalError(null);
      } else if (emailSentRaw === null) {
        setLocalSuccess("招待リンクを再発行しました");
        setLocalError(null);
      } else {
        const msg =
          data?.emailError?.message || "招待メールの再送に失敗しました";
        setLocalSuccess(null);
        setLocalError(msg);
      }
      queryClient.invalidateQueries({ queryKey });
    },
    onError: (e) => {
      console.error(e);
      setLocalSuccess(null);
      setLocalError(e?.message || "招待メールの再送に失敗しました");
    },
  });

  const revokeMutation = useMutation({
    mutationFn: revokeInvite,
    onSuccess: () => {
      setLocalSuccess("招待を取り消しました");
      setLocalError(null);
      queryClient.invalidateQueries({ queryKey });
    },
    onError: (e) => {
      console.error(e);
      setLocalSuccess(null);
      setLocalError(e?.message || "招待の取り消しに失敗しました");
    },
  });

  const removeMutation = useMutation({
    mutationFn: removeMember,
    onSuccess: () => {
      setLocalSuccess("メンバーを削除しました");
      setLocalError(null);
    },
    onError: (e) => {
      console.error(e);
      setLocalSuccess(null);
      setLocalError(e?.message || "メンバーの削除に失敗しました");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const onCreateInvite = useCallback(() => {
    setLocalError(null);
    setLocalSuccess(null);

    if (!workspaceId) {
      setLocalError("workspaceが未選択です");
      return;
    }
    if (!inviteeEmail.trim()) {
      setLocalError("招待先メールを入力してください");
      return;
    }

    const role = inviteRole === "owner" ? "owner" : "member";

    inviteMutation.mutate({
      workspaceId,
      role,
      inviteeEmail: inviteeEmail.trim() || null,
    });
  }, [inviteMutation, workspaceId, inviteRole, inviteeEmail]);

  const onResendInvite = useCallback(
    (inviteId) => {
      setLocalError(null);
      setLocalSuccess(null);
      if (!workspaceId) {
        setLocalError("workspaceが未選択です");
        return;
      }
      resendMutation.mutate({ workspaceId, inviteId });
    },
    [workspaceId, resendMutation],
  );

  const onRevokeInvite = useCallback(
    async (inviteId) => {
      if (revokeMutation.isPending) return;
      if (typeof window === "undefined") return;

      const ok = await showConfirmDialog({
        title: "招待取り消し",
        message: "この招待を取り消しますか？",
        confirmLabel: "取り消す",
        danger: true,
      });
      if (!ok) return;

      setLocalError(null);
      setLocalSuccess(null);
      if (!workspaceId) {
        setLocalError("workspaceが未選択です");
        return;
      }

      revokeMutation.mutate({ workspaceId, inviteId });
    },
    [workspaceId, revokeMutation],
  );

  const onChangeRole = useCallback(
    (userId, nextRole, currentRole) => {
      const role = nextRole === "owner" ? "owner" : "member";
      if (role === currentRole) return;
      updateRoleMutation.mutate({ userId, role });
    },
    [updateRoleMutation],
  );

  const onRemove = useCallback(
    async (userId) => {
      if (removeMutation.isPending) return;
      if (typeof window === "undefined") return;

      const ok = await showConfirmDialog({
        title: "メンバー削除",
        message: "このメンバーを削除しますか？",
        confirmLabel: "削除する",
        danger: true,
      });
      if (!ok) return;

      setLocalError(null);
      setLocalSuccess(null);
      if (!workspaceId) {
        setLocalError("workspaceが未選択です");
        return;
      }

      removeMutation.mutate({ workspaceId, userId });
    },
    [removeMutation, workspaceId],
  );

  if (membersQuery.isLoading) {
    return (
      <>
        <HeaderBar subtitle="設定" title="メンバー管理" />
        <div className="w-full bg-[#F5F5F7] px-4 sm:px-6 lg:px-10 py-10">
          <div className="mx-auto max-w-3xl text-sm text-[#6B7280]">
            読み込み中...
          </div>
        </div>
      </>
    );
  }

  if (authStatus === 401) {
    return (
      <>
        <HeaderBar subtitle="設定" title="メンバー管理" />
        <div className="min-h-screen bg-[#F5F5F7] font-inter flex items-center justify-center p-6">
          <div className="max-w-[520px] w-full bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="text-lg font-semibold text-[#111827]">
              ログインが必要です
            </div>
            <div className="mt-2 text-sm text-[#6B7280]">
              メンバー管理を開くにはログインしてください。
            </div>
            <div className="mt-4">
              <a
                href={signinHref}
                className="inline-flex items-center px-3 py-2 text-sm rounded bg-[#007AFF] text-white hover:bg-[#006BE6]"
              >
                ログイン
              </a>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (authStatus === 403) {
    return (
      <>
        <HeaderBar subtitle="設定" title="メンバー管理" />
        <div className="min-h-screen bg-[#F5F5F7] font-inter flex items-center justify-center p-6">
          <div className="max-w-[620px] w-full bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="text-lg font-semibold text-[#111827]">
              このページはオーナーのみ利用できます
            </div>
            <div className="mt-2 text-sm text-[#6B7280] leading-6">
              招待・権限変更などの操作はオーナーのみ可能です。
            </div>
            <div className="mt-4">
              <a
                href="/account/security"
                className="inline-flex items-center px-3 py-2 text-sm rounded border border-[#D2D2D7] bg-white hover:bg-[#F5F5F7]"
              >
                アカウントへ戻る
              </a>
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <HeaderBar subtitle="設定" title="メンバー管理" />
      <div className="w-full min-h-[calc(100vh-var(--header-height))] bg-[#F5F5F7] px-4 sm:px-6 lg:px-10 py-6">
        <div className="mx-auto max-w-3xl">
          {visiblePageError ? (
            <div className="mb-5">
              <DismissibleNotice
                tone="error"
                onClose={() => setIsPageErrorDismissed(true)}
              >
                {visiblePageError}
              </DismissibleNotice>
            </div>
          ) : null}

          {localSuccess ? (
            <div className="mb-5">
              <DismissibleNotice
                tone="success"
                onClose={() => setLocalSuccess(null)}
              >
                {localSuccess}
              </DismissibleNotice>
            </div>
          ) : null}

          {localError ? (
            <div className="mb-5">
              <DismissibleNotice
                tone="error"
                onClose={() => setLocalError(null)}
              >
                {localError}
              </DismissibleNotice>
            </div>
          ) : null}

          <div className="bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="text-sm font-semibold text-[#111827]">
              メンバー招待
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-3">
              <div>
                <div className="text-xs text-[#6B7280]">権限</div>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="mt-1 w-full border border-[#D2D2D7] rounded px-3 py-2 text-sm bg-white"
                >
                  <option value="member">メンバー</option>
                  <option value="owner">オーナー</option>
                </select>
              </div>

              <div>
                <div className="text-xs text-[#6B7280]">招待先メール</div>
                <div className="mt-1 flex flex-col sm:flex-row gap-2">
                  <input
                    value={inviteeEmail}
                    onChange={(e) => setInviteeEmail(e.target.value)}
                    type="email"
                    placeholder="example@company.com"
                    className="w-full flex-1 border border-[#D2D2D7] rounded px-3 py-2 text-sm bg-white"
                  />
                  <button
                    type="button"
                    onClick={onCreateInvite}
                    disabled={inviteMutation.isPending}
                    className={`shrink-0 px-4 py-2 text-sm rounded text-white ${
                      !inviteMutation.isPending
                        ? "bg-[#007AFF] hover:bg-[#006BE6]"
                        : "bg-[#9CA3AF]"
                    }`}
                  >
                    {inviteButtonLabel}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 bg-white border border-[#D2D2D7] rounded-[16px] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <div className="text-sm font-semibold text-[#111827]">メンバー</div>
            <div className="mt-4 border border-[#D2D2D7] rounded-[14px]">
              <table className="w-full text-sm table-fixed">
                <thead className="bg-[#F3F4F6] text-[#374151]">
                  <tr>
                    <th className="text-left font-semibold p-2 w-auto">
                      メール
                    </th>
                    <th className="text-left font-semibold p-2 w-[120px]">
                      権限
                    </th>
                    <th className="text-left font-semibold p-2 w-[110px]">
                      ステータス
                    </th>
                    <th className="text-right font-semibold p-2 w-[180px]">
                      操作
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {members.length ? (
                    members.map((m) => {
                      const type = m?.type === "invited" ? "invited" : "active";

                      if (type === "invited") {
                        const inviteId =
                          m?.inviteId != null ? Number(m.inviteId) : null;
                        const email = m?.email ? String(m.email) : "リンク招待";
                        const roleText =
                          m?.role === "owner" ? "オーナー" : "メンバー";
                        const inviteStatus = m?.email
                          ? "招待中"
                          : "招待中（リンク）";

                        const isResending = resendMutation.isPending;
                        const isRevoking = revokeMutation.isPending;

                        return (
                          <tr
                            key={`invited-${inviteId || email}`}
                            className="border-t border-[#D2D2D7]"
                          >
                            <td className="p-2 text-[#111827] break-all">
                              {email}
                            </td>
                            <td className="p-2 text-[#111827]">{roleText}</td>
                            <td className="p-2 text-[#111827]">
                              {inviteStatus}
                            </td>
                            <td className="p-2 text-right whitespace-nowrap">
                              <div className="flex justify-end gap-2">
                                {m?.email ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      inviteId && onResendInvite(inviteId)
                                    }
                                    disabled={
                                      !inviteId || isResending || isRevoking
                                    }
                                    className="px-3 py-1 text-sm rounded border border-[#D2D2D7] bg-white hover:bg-[#F5F5F7] disabled:opacity-60"
                                  >
                                    再送
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() =>
                                    inviteId && onRevokeInvite(inviteId)
                                  }
                                  disabled={
                                    !inviteId || isResending || isRevoking
                                  }
                                  className="px-3 py-1 text-sm rounded border border-[#D2D2D7] bg-white hover:bg-[#F5F5F7] disabled:opacity-60"
                                >
                                  取り消し
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      const userId = m?.userId != null ? String(m.userId) : "";
                      const email = m?.email ? String(m.email) : "—";
                      const role = m?.role === "owner" ? "owner" : "member";

                      const isUpdating = updateRoleMutation.isPending;
                      const isRemoving = removeMutation.isPending;

                      const currentUserId =
                        currentUser?.id != null ? String(currentUser.id) : null;
                      const canRemove =
                        Boolean(userId) &&
                        Boolean(currentUserId) &&
                        userId !== currentUserId;

                      return (
                        <tr
                          key={`active-${userId}`}
                          className="border-t border-[#D2D2D7]"
                        >
                          <td className="p-2 text-[#111827] break-all">
                            {email}
                          </td>
                          <td className="p-2">
                            <select
                              value={role}
                              onChange={(e) =>
                                onChangeRole(userId, e.target.value, role)
                              }
                              disabled={isUpdating}
                              className="border border-[#D2D2D7] rounded px-2 py-1 text-sm bg-white disabled:opacity-60"
                            >
                              <option value="owner">オーナー</option>
                              <option
                                value="member"
                                disabled={role === "owner" && ownerCount <= 1}
                              >
                                メンバー
                              </option>
                            </select>
                          </td>
                          <td className="p-2 text-[#111827]">アクティブ</td>
                          <td className="p-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onRemove(userId)}
                              disabled={isRemoving || !canRemove}
                              className="px-3 py-1 text-sm rounded border border-[#D2D2D7] bg-white hover:bg-[#F5F5F7] disabled:opacity-60"
                            >
                              削除
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td className="p-3 text-sm text-[#6B7280]" colSpan={4}>
                        メンバーがいません
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-3 text-xs text-[#6B7280]">
              ※ 最後のオーナーは削除・降格できません
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

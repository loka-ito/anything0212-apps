"use client";

import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import apiFetch from "@/utils/apiFetch";

async function fetchWorkspaceContext() {
  const res = await apiFetch("/api/workspaces");
  if (res.status === 401) {
    return { authStatus: 401 };
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `When fetching /api/workspaces, the response was [${res.status}] ${
        res.statusText
      }${body ? ` ${body}` : ""}`,
    );
  }
  const json = await res.json().catch(() => null);
  if (!json?.success) {
    throw new Error(
      json?.error?.message || "workspace情報の取得に失敗しました",
    );
  }

  const currentWorkspaceId = json?.data?.currentWorkspaceId ?? null;
  const workspaces = Array.isArray(json?.data?.workspaces)
    ? json.data.workspaces
    : [];

  const current = workspaces.find(
    (w) => String(w?.id) === String(currentWorkspaceId),
  );

  return {
    authStatus: 200,
    role: current?.role || null,
  };
}

export default function SettingsHomePage() {
  const ctxQuery = useQuery({
    queryKey: ["settings-home-context"],
    queryFn: fetchWorkspaceContext,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    const authStatus = ctxQuery.data?.authStatus;
    if (!authStatus) return;

    if (authStatus === 401) {
      if (typeof window !== "undefined") {
        const encoded = encodeURIComponent("/account/security");
        window.location.replace(`/account/signin?callbackUrl=${encoded}`);
      }
      return;
    }

    const role = ctxQuery.data?.role || null;
    const next = role === "owner" ? "/settings/workspace" : "/account/security";
    if (typeof window !== "undefined") {
      window.location.replace(next);
    }
  }, [ctxQuery.data]);

  return null;
}

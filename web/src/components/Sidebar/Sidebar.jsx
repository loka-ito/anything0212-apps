"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import apiFetch, {
  getStoredWorkspaceId,
  setStoredWorkspaceId,
} from "@/utils/apiFetch";
import { showPromptDialog } from "@/utils/showConfirmDialog";

function truncateText(text, maxLength) {
  const s = String(text || "");
  if (s.length <= maxLength) return s;
  return `${s.substring(0, maxLength)}...`;
}

function getWorkspaceInitial(name) {
  const s = String(name || "").trim();
  if (!s) return "?";
  return s[0].toUpperCase();
}

async function fetchWorkspaces() {
  const res = await apiFetch("/api/workspaces");

  // unauthenticated (redirect is handled in the Sidebar effect to avoid full reload)
  if (res.status === 401) {
    const err = new Error("ログインが必要です");
    err.status = 401;
    throw err;
  }

  if (res.status === 503) {
    const json = await res.json().catch(() => null);
    const msg =
      json?.error?.message ||
      "認証セッションを取得できませんでした（Build環境の制約の可能性があります）";
    const err = new Error(msg);
    err.status = 503;
    throw err;
  }

  if (!res.ok) {
    const err = new Error(
      `workspace一覧の取得に失敗しました: [${res.status}] ${res.statusText}`,
    );
    err.status = res.status;
    throw err;
  }

  const json = await res.json().catch(() => null);
  if (!json?.success) {
    const err = new Error(
      json?.error?.message || "workspace一覧の取得に失敗しました",
    );
    err.status = res.status;
    throw err;
  }

  return json.data;
}

async function createWorkspace(name) {
  const res = await apiFetch("/api/workspaces", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(
      json?.error?.message ||
        `workspaceの作成に失敗しました: [${res.status}] ${res.statusText}`,
    );
  }

  return json.data;
}

async function fetchAdminMe() {
  const res = await apiFetch("/api/admin/me");

  if (res.status === 401 || res.status === 403) {
    return { isAdmin: false };
  }

  if (!res.ok) {
    const err = new Error(
      `admin判定に失敗しました: [${res.status}] ${res.statusText}`,
    );
    err.status = res.status;
    throw err;
  }

  const json = await res.json().catch(() => null);
  if (!json?.success) {
    return { isAdmin: false };
  }

  return { isAdmin: json?.data?.isAdmin === true };
}

function activeFromPage(activePage) {
  // Top level
  if (activePage === "sources") return { menu: "データ取得", subItem: null };
  if (activePage === "contents") return { menu: "コンテンツ", subItem: null };
  if (activePage === "creators") return { menu: "クリエイター", subItem: null };
  if (activePage === "lists") return { menu: "リスト", subItem: null };
  if (activePage === "source-log")
    return { menu: "データ取得履歴", subItem: null };

  // Settings
  if (activePage === "settings") return { menu: "設定", subItem: null };
  if (activePage === "settings-members")
    return { menu: "設定", subItem: "メンバー管理" };
  if (activePage === "settings-billing")
    return { menu: "設定", subItem: "請求・利用状況" };
  if (activePage === "settings-workspace")
    return { menu: "設定", subItem: "ワークスペース" };
  if (activePage === "account-notifications")
    return { menu: "アカウント", subItem: "通知" };
  if (activePage === "account-security")
    return { menu: "アカウント", subItem: "セキュリティ" };

  // Admin
  if (activePage === "admin-runs") return { menu: "管理者", subItem: "Runs" };
  if (activePage === "admin-workspaces")
    return { menu: "管理者", subItem: "ワークスペース" };
  if (activePage === "admin-credits")
    return { menu: "管理者", subItem: "クレジット" };
  if (activePage === "admin-purge") return { menu: "管理者", subItem: "Purge" };

  return { menu: "データ取得", subItem: null };
}

function getHref(menuName, subItem) {
  // top
  if (!subItem) {
    if (menuName === "データ取得") return "/";
    if (menuName === "コンテンツ") return "/contents";
    if (menuName === "クリエイター") return "/creators";
    if (menuName === "リスト") return "/lists";
    if (menuName === "データ取得履歴") return "/source-log";
    if (menuName === "管理者") return "/admin/runs";
    if (menuName === "設定") return "/settings";
    return null;
  }

  if (menuName === "管理者") {
    if (subItem === "Runs") return "/admin/runs";
    if (subItem === "ワークスペース") return "/admin/workspaces";
    if (subItem === "クレジット") return "/admin/credits/adjust";
    if (subItem === "Purge") return "/admin/purge";
  }

  if (menuName === "設定") {
    if (subItem === "メンバー管理") return "/settings/members";
    if (subItem === "請求・利用状況") return "/settings/billing";
    if (subItem === "ワークスペース") return "/settings/workspace";
  }

  if (menuName === "アカウント") {
    if (subItem === "通知") return "/account/notifications";
    if (subItem === "セキュリティ") return "/account/security";
    if (subItem === "ログアウト") return "/account/logout";
  }

  return null;
}

/**
 * ✅ SPA遷移を諦める版（本番で確実に動く）
 * - URL直打ちと同じく “ページ遷移” に寄せる
 * - UI/デザイン/状態管理は一切変更しない
 */
function navigateInApp(href) {
  if (typeof window === "undefined") return;
  if (!href) return;

  try {
    // href を絶対URLに正規化（/xxx でも OK）
    const nextUrl = new URL(href, window.location.origin);
    const cur = window.location;

    // 同一URLなら何もしない（無駄なリロード防止）
    if (
      nextUrl.pathname === cur.pathname &&
      nextUrl.search === cur.search &&
      nextUrl.hash === cur.hash
    ) {
      return;
    }

    // ✅ 本番でも確実にページを切り替える（直打ちと同じ挙動）
    window.location.assign(nextUrl.pathname + nextUrl.search + nextUrl.hash);
  } catch (e) {
    console.error("[Sidebar] navigation failed, falling back to location", e);
    window.location.assign(href);
  }
}

export function Sidebar({ isPinned = true, onPinChange, activePage }) {
  const queryClient = useQueryClient();

  const [activeItem, setActiveItem] = React.useState(() =>
    activeFromPage(activePage),
  );

  const [expandedMenu, setExpandedMenu] = React.useState(() => {
    const derived = activeFromPage(activePage);
    return derived.subItem ? derived.menu : derived.menu; // keep same initial menu
  });

  const [showWorkspaceSwitcher, setShowWorkspaceSwitcher] =
    React.useState(false);
  const [isHovered, setIsHovered] = React.useState(false);
  const menuRef = React.useRef(null);
  const [showTooltip, setShowTooltip] = React.useState(false);
  const tooltipRef = React.useRef(null);

  const desiredWorkspaceId = getStoredWorkspaceId();

  const { data: wsData, error: wsError } = useQuery({
    queryKey: ["workspaces", desiredWorkspaceId || "none"],
    queryFn: fetchWorkspaces,
    retry: (failureCount, error) => {
      const status = error?.status;
      if (status === 401 || status === 503) return false;
      return failureCount < 2;
    },
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 10000),
    refetchOnWindowFocus: false,
  });

  const { data: adminData } = useQuery({
    queryKey: ["admin-me"],
    queryFn: fetchAdminMe,
    retry: false,
    refetchOnWindowFocus: false,
  });

  // If unauthenticated, go to sign-in without full reload.
  React.useEffect(() => {
    const status = wsError?.status;
    if (status !== 401) return;
    if (typeof window === "undefined") return;

    const cb = `${window.location.pathname}${window.location.search || ""}`;
    navigateInApp(`/account/signin?callbackUrl=${encodeURIComponent(cb)}`);
  }, [wsError]);

  const createMutation = useMutation({
    mutationFn: createWorkspace,
    onSuccess: async (data) => {
      const newWorkspaceId = data?.workspace?.id;
      if (newWorkspaceId) {
        setStoredWorkspaceId(newWorkspaceId);
      }
      await queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      // Stay on the same route; just refresh the sidebar data.
      queryClient.invalidateQueries();
    },
  });

  const workspaces = React.useMemo(() => wsData?.workspaces || [], [wsData]);
  const currentWorkspaceId = wsData?.currentWorkspaceId || null;

  const currentWorkspace = React.useMemo(() => {
    const found = workspaces.find(
      (w) => Number(w.id) === Number(currentWorkspaceId),
    );
    return (
      found ||
      workspaces[0] || {
        id: null,
        name: "Workspace",
      }
    );
  }, [workspaces, currentWorkspaceId]);
  const currentWorkspaceRole = currentWorkspace?.role
    ? String(currentWorkspace.role)
    : null;
  const isOwnerLike = currentWorkspaceRole === "owner";
  const isProductAdmin = adminData?.isAdmin === true;

  // Sync active highlight when page changes
  React.useEffect(() => {
    const next = activeFromPage(activePage);
    setActiveItem(next);
    if (next.subItem) {
      setExpandedMenu(next.menu);
    }
  }, [activePage]);

  React.useEffect(() => {
    if (!isHovered && !isPinned) {
      setShowWorkspaceSwitcher(false);
    }
  }, [isHovered, isPinned]);

  const handleMouseEnter = (e) => {
    if (!isPinned) {
      const mouseX = e.clientX;
      if (mouseX <= 56) {
        setIsHovered(true);
      }
    }
  };

  const handleMouseLeave = () => {
    if (!isPinned) {
      setIsHovered(false);
      setShowWorkspaceSwitcher(false);
    }
  };

  const menuStructure = React.useMemo(
    () => ({
      データ取得: { icon: "fas fa-download", subItems: [] },
      コンテンツ: { icon: "far fa-image", subItems: [] },
      クリエイター: { icon: "far fa-user", subItems: [] },
      リスト: { icon: "fas fa-users", subItems: [] },
      データ取得履歴: { icon: "far fa-clock", subItems: [] },
    }),
    [],
  );

  const bottomMenuStructure = React.useMemo(() => {
    const settingsSubItems = isOwnerLike
      ? ["メンバー管理", "請求・利用状況", "ワークスペース"]
      : [];
    const menu = {};

    if (isProductAdmin) {
      menu["管理者"] = {
        icon: "fas fa-shield-alt",
        subItems: ["Runs", "ワークスペース", "クレジット", "Purge"],
      };
    }

    menu["設定"] = {
      icon: "fa-solid fa-gear",
      subItems: settingsSubItems,
    };
    menu["アカウント"] = {
      icon: "far fa-user-circle",
      subItems: ["通知", "セキュリティ", "ログアウト"],
    };

    return menu;
  }, [isOwnerLike, isProductAdmin]);

  const handleMenuClick = React.useCallback(
    (menuName) => {
      if (activeItem.menu !== menuName) {
        setActiveItem({ menu: menuName, subItem: null });

        const hasSubItems =
          (menuStructure[menuName]?.subItems || []).length > 0 ||
          (bottomMenuStructure[menuName]?.subItems || []).length > 0;

        setExpandedMenu(hasSubItems ? menuName : null);
      } else {
        setExpandedMenu(expandedMenu === menuName ? null : menuName);
      }

      const href = getHref(menuName, null);
      const hasNoSubItems =
        (menuStructure[menuName]?.subItems || []).length === 0 &&
        (bottomMenuStructure[menuName]?.subItems || []).length === 0;

      // When the menu is collapsed (not pinned + not hovered), behave like a simple nav.
      const showFullMenu = isPinned || isHovered;
      if (!showFullMenu) {
        if (href) {
          navigateInApp(href);
        }
        return;
      }

      if (hasNoSubItems && href) {
        navigateInApp(href);
      }
    },
    [
      activeItem.menu,
      bottomMenuStructure,
      expandedMenu,
      isHovered,
      isPinned,
      menuStructure,
    ],
  );

  const handleSubItemClick = React.useCallback(
    (menuName, subItem) => {
      if (activeItem.menu === menuName && activeItem.subItem === subItem) {
        return;
      }

      setActiveItem({ menu: menuName, subItem });
      setExpandedMenu(menuName);

      const href = getHref(menuName, subItem);
      if (href) {
        navigateInApp(href);
      }
    },
    [activeItem.menu, activeItem.subItem],
  );

  const isActiveMenu = React.useCallback(
    (menuName) => {
      return activeItem.menu === menuName;
    },
    [activeItem.menu],
  );

  const isActiveSubItem = React.useCallback(
    (menuName, subItem) => {
      return activeItem.menu === menuName && activeItem.subItem === subItem;
    },
    [activeItem.menu, activeItem.subItem],
  );

  const shouldOpenInNewTab = React.useCallback((menuName, subItem) => {
    return (
      (menuName === "アカウント" &&
        ["利用規約", "プライバシーポリシー"].includes(subItem)) ||
      (menuName === "ヘルプ" &&
        ["操作マニュアル", "利用規約", "プライバシーポリシー"].includes(
          subItem,
        ))
    );
  }, []);

  const renderMenuItem = React.useCallback(
    ({ name, icon, subItems, hasNotification }) => {
      const hasNoSubItems = subItems.length === 0;
      const isExpanded = expandedMenu === name;
      const showFullMenu = isPinned || isHovered;
      const isActive = isActiveMenu(name);
      const showNotification = name === "通知" && hasNotification;

      return (
        <div key={name} className="relative group">
          <button
            className={`text-left rounded-lg flex items-center text-sm h-[40px] font-family-sf ${
              isActive
                ? "text-[#007AFF] bg-blue-50"
                : "text-gray-800 hover:bg-gray-50"
            } ${showFullMenu ? "w-[calc(100%-16px)] mx-2" : "w-[40px] mx-2"}`}
            style={{
              transition: "width 0.4s ease",
            }}
            onClick={() => {
              handleMenuClick(name);
              if (!hasNoSubItems) {
                setExpandedMenu(isExpanded ? null : name);
              }
            }}
            type="button"
            aria-label={!showFullMenu ? name : undefined}
            title={!showFullMenu ? name : undefined}
          >
            <div className="flex items-center w-full">
              <div className="w-[40px] flex justify-center flex-shrink-0 relative">
                <i
                  className={`${icon} text-lg ${
                    isActive ? "text-[#007AFF]" : "text-gray-800"
                  }`}
                ></i>
                {showNotification ? (
                  <div className="absolute top-0.5 right-2 w-2.5 h-2.5 bg-blue-500 rounded-full border border-white"></div>
                ) : null}
              </div>

              <div
                className={`whitespace-nowrap pl-2 font-bold ${
                  isActive ? "text-[#007AFF]" : "text-gray-800"
                } font-family-sf flex-grow overflow-hidden`}
                style={{
                  maxWidth: showFullMenu ? "200px" : "0",
                  transition: "max-width 0.4s ease",
                  fontSize: "14px",
                }}
              >
                <span>{name}</span>
              </div>
            </div>

            {!hasNoSubItems ? (
              <div
                className="overflow-hidden flex items-center opacity-0"
                style={{
                  maxWidth: showFullMenu ? "30px" : "0",
                  transition: "max-width 0.4s ease, opacity 0.3s ease",
                  opacity: showFullMenu ? 1 : 0,
                  transitionDelay: showFullMenu ? "0.3s" : "0s",
                }}
              >
                <i
                  className={`fas fa-chevron-${
                    isExpanded ? "down" : "right"
                  } text-xs text-gray-400 ml-2 mr-3`}
                />
              </div>
            ) : null}
          </button>

          {!hasNoSubItems && showFullMenu ? (
            <div
              className={`overflow-hidden ${
                isExpanded ? "max-h-[500px]" : "max-h-0"
              }`}
              style={{
                transition: "max-height 0.4s ease",
              }}
            >
              <div className="mt-2 space-y-1">
                {subItems.map((subItem) => {
                  const isActiveSub = isActiveSubItem(name, subItem);
                  return (
                    <div
                      key={`${name}-${subItem}`}
                      className="flex justify-end pr-2"
                    >
                      <button
                        className={`text-left py-1.5 rounded-lg font-family-sf ${
                          isActiveSub
                            ? "text-[#007AFF] bg-[#F5F9FF]"
                            : "text-gray-800 hover:bg-gray-50"
                        } flex items-center justify-between`}
                        style={{
                          width: "calc(100% - 40px)",
                          transition:
                            "background-color 0.4s ease, color 0.4s ease",
                          fontSize: "14px",
                        }}
                        onClick={() => handleSubItemClick(name, subItem)}
                        type="button"
                        data-menu={name}
                        data-subitem={subItem}
                      >
                        <div className="flex items-center w-full">
                          <span
                            className={`whitespace-nowrap pl-4 ${
                              isActiveSub ? "text-[#007AFF]" : "text-gray-800"
                            } font-family-sf`}
                          >
                            {subItem}
                          </span>
                        </div>

                        <div className="flex items-center mr-2">
                          {shouldOpenInNewTab(name, subItem) ? (
                            <img
                              src="https://ucarecdn.com/3f7e8905-6680-4f1d-8b40-3680b6951559/-/format/auto/"
                              alt="新しいタブで開く"
                              className="w-4 h-4 ml-2"
                            />
                          ) : null}
                          {name === "アカウント" && subItem === "ログアウト" ? (
                            <i className="fas fa-sign-out-alt ml-2 text-gray-400"></i>
                          ) : null}
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      );
    },
    [
      expandedMenu,
      handleMenuClick,
      handleSubItemClick,
      isActiveMenu,
      isActiveSubItem,
      isHovered,
      isPinned,
      shouldOpenInNewTab,
    ],
  );

  const handleWorkspaceSelect = React.useCallback((workspace) => {
    const wid = workspace?.id;
    if (!wid) return;
    setStoredWorkspaceId(wid);
    setShowWorkspaceSwitcher(false);

    // Refresh relevant data without hard reload.
    queryClient.invalidateQueries();
  }, []);

  const WorkspaceSwitcherPanel = () => (
    <div className="absolute top-full left-0 w-[260px] bg-white rounded-lg shadow-xl border border-gray-100 overflow-hidden z-50 font-family-sf">
      <div className="p-4">
        <div className="text-sm font-medium mb-3 text-gray-600">
          チームの切り替え
        </div>
        <div className="space-y-2">
          {workspaces.map((workspace) => {
            const isCurrent =
              Number(currentWorkspace?.id) === Number(workspace?.id);
            const initial =
              workspace?.initial || getWorkspaceInitial(workspace?.name);
            return (
              <button
                key={workspace.id}
                className={`w-full flex items-center gap-3 p-2 rounded-lg hover:bg-gray-50 transition-colors duration-200 ${
                  isCurrent ? "bg-blue-50" : ""
                }`}
                onClick={() => handleWorkspaceSelect(workspace)}
                type="button"
              >
                <div className="w-8 h-8 min-w-[2rem] min-h-[2rem] rounded-lg bg-[#007AFF] flex items-center justify-center flex-shrink-0">
                  <span className="text-sm font-medium text-white">
                    {initial}
                  </span>
                </div>
                <span className="text-sm text-gray-800 text-left truncate">
                  {workspace.name}
                </span>
                {isCurrent ? (
                  <i className="fas fa-check text-blue-500 ml-auto flex-shrink-0"></i>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <div className="px-4 pb-4 pt-2">
        <button
          className="w-full flex items-center gap-2 justify-center p-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 transition-colors duration-200"
          type="button"
          onClick={async () => {
            if (createMutation.isPending) return;
            if (typeof window === "undefined") return;
            const name = await showPromptDialog({
              title: "新しいチームを作成",
              message: "新しいチーム名を入力してください",
              placeholder: "チーム名",
              confirmLabel: "作成",
              cancelLabel: "キャンセル",
            });
            if (!name) return;
            const trimmed = name.trim();
            if (!trimmed) return;
            createMutation.mutate(trimmed);
          }}
        >
          <i className="fas fa-plus text-xs text-[#007AFF]"></i>
          <span className="text-sm font-medium text-[#007AFF]">
            新しいチームを作成
          </span>
        </button>
      </div>
    </div>
  );

  const currentInitial =
    currentWorkspace?.initial || getWorkspaceInitial(currentWorkspace?.name);

  return (
    <>
      {/* Font Awesome for this sidebar (reference implementation uses it) */}
      <link
        rel="stylesheet"
        href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/5.15.4/css/all.min.css"
      />

      <style>{`
        .font-family-sf {
          font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, sans-serif;
        }
        .text-truncate {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .custom-tooltip {
          position: absolute;
          background-color: rgba(50, 50, 50, 0.9);
          color: white;
          padding: 4px 8px;
          border-radius: 4px;
          font-size: 12px;
          white-space: nowrap;
          z-index: 1000;
          pointer-events: none;
          right: -8px;
          top: 50%;
          transform: translate(100%, -50%);
          box-shadow: 0 2px 5px rgba(0, 0, 0, 0.2);
        }
        .custom-tooltip::after {
          content: '';
          position: absolute;
          left: -4px;
          top: 50%;
          transform: translateY(-50%);
          border-width: 4px 4px 4px 0;
          border-style: solid;
          border-color: transparent rgba(50, 50, 50, 0.9) transparent transparent;
        }
      `}</style>

      {/* IMPORTANT: return ONLY the fixed sidebar in the DOM flow (no wrapper) */}
      <div
        ref={menuRef}
        className="h-screen fixed z-[100]"
        style={{
          width: isPinned ? "260px" : "56px",
          transition: "width 0.4s ease",
        }}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        <div
          className="absolute inset-0 bg-white border-r border-gray-200"
          style={{
            width: isPinned || isHovered ? "260px" : "56px",
            transition: "width 0.4s ease",
          }}
        >
          <div className="h-[56px] flex items-center border-b border-[#F5F5F7] border-solid relative">
            <div className="w-[56px] flex justify-center items-center flex-shrink-0">
              <div className="w-9 h-9 min-w-[2.25rem] min-h-[2.25rem] rounded-lg bg-[#007AFF] flex items-center justify-center shadow-sm flex-shrink-0">
                <span className="text-base font-bold text-white">
                  {currentInitial}
                </span>
              </div>
            </div>

            <div
              className="absolute left-[58px] right-2 overflow-hidden"
              style={{
                width: "193px",
                height: "24px",
                maxWidth: isPinned || isHovered ? "193px" : "0",
                transition: "max-width 0.4s ease",
              }}
            >
              <div
                className="flex items-center justify-between"
                style={{
                  transition: "opacity 0.4s ease",
                  opacity: isPinned || isHovered ? 1 : 0,
                  transitionDelay: "0s",
                  visibility: isPinned || isHovered ? "visible" : "hidden",
                }}
              >
                <div className="flex items-center gap-2 max-w-[150px]">
                  <span
                    className="font-bold whitespace-nowrap text-[14px] text-gray-800 font-family-sf text-truncate"
                    title={currentWorkspace?.name || ""}
                  >
                    {truncateText(currentWorkspace?.name || "Workspace", 15)}
                  </span>
                  <button
                    onClick={() =>
                      setShowWorkspaceSwitcher(!showWorkspaceSwitcher)
                    }
                    className="text-gray-400 hover:text-gray-600 flex-shrink-0"
                    style={{ transition: "color 0.4s ease" }}
                    type="button"
                    aria-label="チーム切り替え"
                    title="チーム切り替え"
                  >
                    <i className="fas fa-chevron-down text-xs"></i>
                  </button>
                </div>

                <div className="relative">
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      if (onPinChange) onPinChange(!isPinned);
                    }}
                    onMouseEnter={() => setShowTooltip(true)}
                    onMouseLeave={() => setShowTooltip(false)}
                    className={`w-6 h-6 flex items-center justify-center rounded-lg shadow-md flex-shrink-0 ${
                      isPinned
                        ? "bg-blue-100 text-[#007AFF]"
                        : "bg-[#F5F5F7] text-gray-400 hover:bg-gray-200 hover:text-gray-600"
                    }`}
                    style={{
                      transition: "all 0.3s ease",
                      marginLeft: "10px",
                    }}
                    type="button"
                    aria-label={isPinned ? "メニューを解除" : "メニューを固定"}
                    title={isPinned ? "メニューを解除" : "メニューを固定"}
                  >
                    <svg
                      viewBox="0 0 64 64"
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      xmlnsXlink="http://www.w3.org/1999/xlink"
                      xmlSpace="preserve"
                      style={{
                        fillRule: "evenodd",
                        clipRule: "evenodd",
                        strokeLinejoin: "round",
                        strokeMiterlimit: 2,
                        width: "16px",
                        height: "16px",
                        fill: "currentColor",
                      }}
                    >
                      <path
                        id="sidebar"
                        d="M49.984,56l-35.989,0c-3.309,0 -5.995,-2.686 -5.995,-5.995l0,-36.011c0,-3.308 2.686,-5.995 5.995,-5.995l35.989,0c3.309,0 5.995,2.687 5.995,5.995l0,36.011c0,3.309 -2.686,5.995 -5.995,5.995Zm-25.984,-4.001l0,-39.999l-9.012,0c-1.65,0 -2.989,1.339 -2.989,2.989l0,34.021c0,1.65 1.339,2.989 2.989,2.989l9.012,0Zm24.991,-39.999l-20.991,0l0,39.999l20.991,0c1.65,0 2.989,-1.339 2.989,-2.989l0,-34.021c0,-1.65 -1.339,-2.989 -2.989,-2.989Z"
                      ></path>
                      <path
                        id="code"
                        d="M19.999,38.774l-6.828,-6.828l6.828,-6.829l2.829,2.829l-4,4l4,4l-2.829,2.828Z"
                      ></path>
                    </svg>
                  </button>

                  {showTooltip ? (
                    <div ref={tooltipRef} className="custom-tooltip">
                      {isPinned ? "メニューを解除" : "メニューを固定"}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            {showWorkspaceSwitcher ? <WorkspaceSwitcherPanel /> : null}
          </div>

          <div className="h-[calc(100%-56px)] overflow-y-auto">
            <div className="flex flex-col min-h-full">
              <div className="flex-1 space-y-1 py-2">
                {Object.entries(menuStructure).map(
                  ([name, { icon, subItems }]) =>
                    renderMenuItem({ name, icon, subItems }),
                )}
              </div>

              <div className="border-t border-[#F5F5F7] border-solid space-y-1 py-2">
                {Object.entries(bottomMenuStructure).map(
                  ([name, { icon, subItems, hasNotification }]) =>
                    renderMenuItem({
                      name,
                      icon,
                      subItems,
                      hasNotification:
                        name === "通知" ? hasNotification : false,
                    }),
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

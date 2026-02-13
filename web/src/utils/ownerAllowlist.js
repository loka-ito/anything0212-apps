// DEPRECATED: ULKA v2
// Owner allowlist was used during early single-tenant development.
// It is intentionally disabled now to avoid security footguns.
//
// Source of truth for permissions is:
// - auth_users.role (admin/user)
// - workspace_members.role (owner/member)
//
// NOTE: Kept only to avoid import crashes in legacy code.

export function isOwnerUserId() {
  // Always deny.
  return false;
}

export default isOwnerUserId;

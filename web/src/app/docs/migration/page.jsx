import { HeaderBar } from "@/components/HeaderBar";

export default function MigrationDocPage() {
  const notes = `ULKA Migration Notes (lock-in mitigation)

This page exists because the current repo tooling doesn't store .md files directly.
Copy/paste this into your own docs repo if needed.

---

Auth data model (source of truth)

ULKA treats these tables as canonical:
- auth_users
- auth_accounts
- auth_sessions
- auth_verification_token

auth_users
- id (integer)
- email (string)
- name (nullable)
- image (nullable)
- role (text, default 'user')
  - values used: user | admin

auth_accounts
- stores the password hash in:
  - password (Anything standard)
  - OR password_hash (if present)

Password hashing
- algorithm: argon2id
- parameters (fixed):
  - memoryCost: 65536 (64MB)
  - timeCost: 3
  - parallelism: 4

Workspace model
- workspaces
- workspace_members

workspace_members
- workspace_id (bigint)
- user_id (text)  // stores auth_users.id as string
- role (text)     // owner | member

Migration assumptions
- sessions/cookies can be discarded during migration (users re-login)
- password hashes should be migrated so users can login without resetting
`;

  return (
    <>
      <HeaderBar title="Migration Notes" breadcrumbs={["ドキュメント", "Migration Notes"]} />

      <div className="min-h-[calc(100vh-var(--header-height))] w-full bg-[#F2F2F7] px-4 py-6 sm:px-6 lg:px-10">
        <div className="mx-auto max-w-5xl">
          <div className="rounded-2xl border border-[#E5E5EA] bg-white p-5 shadow-sm sm:p-6">
            <h1 className="text-xl font-semibold text-[#1D1D1F]">
              Migration Notes
            </h1>
            <p className="mt-1 text-sm text-[#6E6E73]">
              将来、Anything(Create) 以外へ移行するためのメモです。
            </p>

            <pre className="mt-4 whitespace-pre-wrap rounded-xl border border-[#E5E7EB] bg-[#FCFCFD] p-4 text-sm leading-6 text-[#1D1D1F]">
              {notes}
            </pre>
          </div>
        </div>
      </div>
    </>
  );
}

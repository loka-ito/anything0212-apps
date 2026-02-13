import VerifyEmailClient from "./VerifyEmailClient";

// Force dynamic rendering to avoid nextExport/static 404 issues in some platform deployments.
export const dynamic = "force-dynamic";

export default function VerifyEmailPage() {
  return <VerifyEmailClient />;
}

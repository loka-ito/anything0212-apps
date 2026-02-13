import { requireAdmin } from "@/app/api/utils/adminGuard";

export async function GET(request) {
  const admin = await requireAdmin();
  if (!admin.ok) return admin.response;

  const secret = process.env.CRON_SECRET;
  const cronKeys = Object.keys(process.env).filter((k) =>
    k.toUpperCase().includes("CRON"),
  );

  return Response.json({
    cronSecretExists: !!secret,
    cronKeys,
    runtime: {
      nodeEnv: process.env.NODE_ENV || null,
      nextPublicCreateEnv: process.env.NEXT_PUBLIC_CREATE_ENV || null,
    },
    now: new Date().toISOString(),
  });
}

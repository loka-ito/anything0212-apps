import { requireAdmin } from "@/app/api/utils/adminGuard";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin.ok) return admin.response;

  return Response.json({
    success: true,
    data: {
      isAdmin: true,
      userId: admin.userId,
      email: admin.email || null,
    },
  });
}

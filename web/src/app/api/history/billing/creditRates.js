import sql from "@/app/api/utils/sql";
import { normalizePlatform } from "./platformUtils";

export async function getCreditRateRow({ platform, unit }) {
  const p = normalizePlatform(platform);
  const u = String(unit || "")
    .toLowerCase()
    .trim();
  if (!p) throw new Error("billing: platform is required");
  if (u !== "post" && u !== "creator") {
    throw new Error(`billing: invalid unit: ${u}`);
  }

  const rows = await sql(
    `SELECT id, credits_per_unit
     FROM credit_rates
     WHERE platform = $1
       AND unit = $2
       AND effective_from <= now()
       AND (effective_to IS NULL OR effective_to > now())
     ORDER BY effective_from DESC
     LIMIT 1`,
    [p, u],
  );

  const row = rows?.[0] || null;
  const rateId = row?.id ? Number(row.id) : null;
  const creditsPerUnit =
    row?.credits_per_unit !== undefined ? Number(row.credits_per_unit) : null;

  if (!rateId || !Number.isFinite(creditsPerUnit)) {
    throw new Error(
      `billing: credit_rates not found (platform=${p}, unit=${u})`,
    );
  }

  return { rateId, creditsPerUnit };
}

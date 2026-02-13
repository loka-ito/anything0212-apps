export function normalizePlatform(p) {
  const v = String(p || "")
    .toLowerCase()
    .trim();
  if (!v) return null;
  if (v === "instagram" || v === "tiktok" || v === "youtube" || v === "x") {
    return v;
  }
  return null;
}

export function normalizeBillingScope(billingScope) {
  const normalizedBillingScope = String(billingScope || "posts")
    .toLowerCase()
    .trim();
  if (
    normalizedBillingScope !== "posts" &&
    normalizedBillingScope !== "creators"
  ) {
    throw new Error(
      `invalid billingScope: ${normalizedBillingScope} (expected 'posts' or 'creators')`,
    );
  }
  return normalizedBillingScope;
}

export function normalizeUsername(raw) {
  return String(raw || "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
}

export function normalizeUsernameNoLower(raw) {
  return String(raw || "")
    .trim()
    .replace(/^@/, "");
}

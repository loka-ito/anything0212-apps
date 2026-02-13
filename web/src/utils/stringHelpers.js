export function stripAt(s) {
  if (!s) return "unknown";
  return String(s).replace(/^@+/, "");
}

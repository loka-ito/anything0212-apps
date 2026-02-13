export function formatDateTimeMaybe(value) {
  if (!value) return "";
  try {
    let d = null;

    if (value instanceof Date) d = value;
    else if (typeof value === "number") {
      d = new Date(value > 1e12 ? value : value * 1000);
    } else if (typeof value === "string") {
      const trimmed = value.trim();
      if (/^\d+$/.test(trimmed)) {
        const n = Number(trimmed);
        d = new Date(n > 1e12 ? n : n * 1000);
      } else {
        d = new Date(trimmed);
      }
    } else if (typeof value === "object") {
      const cand =
        value?.date ||
        value?.datetime ||
        value?.time ||
        value?.timestamp ||
        value?.iso ||
        null;
      if (cand) return formatDateTimeMaybe(cand);
    }

    if (!d || Number.isNaN(d.getTime())) return "";

    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const mi = String(d.getMinutes()).padStart(2, "0");
    return `${yyyy}/${mm}/${dd} ${hh}:${mi}`;
  } catch {
    return "";
  }
}

export function pickPostDate(it) {
  return it?.postDate || it?.postedAt || it?.createdAt || it?.timestamp || "";
}

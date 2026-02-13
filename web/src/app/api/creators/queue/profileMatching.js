import { normalizeUsername } from "./validation";

// ✅ Safety: never rely on request order when linking batch profiles.
// Also avoid normalizeProfiles fallbackUsernames, since that can assign usernames by index.
export function getProfileMatchKey(profile) {
  if (!profile || typeof profile !== "object") return "";
  const raw = profile.username || profile.userName || profile.profileName || "";
  return normalizeUsername(raw);
}

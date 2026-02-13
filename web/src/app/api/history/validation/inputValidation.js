import {
  normalizePlatform,
  normalizeBillingScope,
} from "../billing/platformUtils";

export function validateIngestRunInput({
  workspaceId,
  platform,
  billingScope,
}) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("ingestRun: workspaceId is required");
  }

  const normalizedPlatform = normalizePlatform(platform);
  if (!normalizedPlatform) {
    throw new Error(
      "ingestRun: platform is required (instagram/tiktok/youtube/x)",
    );
  }

  const normalizedBillingScope = normalizeBillingScope(billingScope || "posts");

  return { wid, normalizedPlatform, normalizedBillingScope };
}

export function validateIngestRunChunkInput({
  workspaceId,
  runId,
  platform,
  billingScope,
}) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("ingestRunChunk: workspaceId is required");
  }

  const rid = Number(runId);
  if (!Number.isFinite(rid) || rid <= 0) {
    throw new Error("ingestRunChunk: runId is required");
  }

  const normalizedPlatform = normalizePlatform(platform);
  if (!normalizedPlatform) {
    throw new Error(
      "ingestRunChunk: platform is required (instagram/tiktok/youtube/x)",
    );
  }

  const normalizedBillingScope = normalizeBillingScope(billingScope || "posts");

  return { wid, rid, normalizedPlatform, normalizedBillingScope };
}

export function validateFinalizeInput({ workspaceId, runId, platform }) {
  const wid = Number(workspaceId);
  if (!wid || Number.isNaN(wid) || wid <= 0) {
    throw new Error("finalizeIngestRun: workspaceId is required");
  }

  const rid = Number(runId);
  if (!Number.isFinite(rid) || rid <= 0) {
    throw new Error("finalizeIngestRun: runId is required");
  }

  const platformKey = normalizePlatform(platform);
  if (!platformKey) {
    throw new Error("finalizeIngestRun: platform is required");
  }

  return { wid, rid, platformKey };
}

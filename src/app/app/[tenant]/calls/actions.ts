"use server";

import { createTenantClient } from "@/lib/supabase/tenant";
import { requireTenant } from "@/lib/tenant";
import {
  retrySarvamRecording,
  type RecordingStatus,
} from "@/lib/recording-retry";

export async function getRecordingStatus(
  callId: string, tenantSlug: string
): Promise<RecordingStatus> {
  const { tenant } = await requireTenant(tenantSlug);
  const supabase = await createTenantClient(tenant.id);

  // Authorise with the caller's RLS-scoped client before the retry helper uses
  // the service role. A guessed call id must never become a way to probe or
  // mutate another tenant's recording state.
  const { data: call } = await supabase
    .from("calls")
    .select("id, recording_path, recording_status")
    .eq("id", callId)
    .eq("tenant_id", tenant.id)
    .maybeSingle();

  if (!call) return "unavailable";
  if (call.recording_path) return "ready";

  const status = call.recording_status as RecordingStatus;
  if (status !== "pending") return status;
  return retrySarvamRecording(call.id);
}

/**
 * Mint a short-lived signed URL for a call recording.
 *
 * Spec §8: recordings live in a private bucket and are served through
 * short-lived signed URLs. The URL is generated on demand rather than baked
 * into the page, so a stale HTML page (or a shared screenshot of the DOM)
 * cannot hand someone a working link an hour later.
 *
 * The selected tenant is verified before querying the call. Members also
 * retain database and storage RLS; verified platform admins use the admin view.
 */
export async function getRecordingUrl(
  callId: string, tenantSlug: string
): Promise<{ url: string | null; error: string | null }> {
  const { tenant } = await requireTenant(tenantSlug);
  const supabase = await createTenantClient(tenant.id);

  const { data: call } = await supabase
    .from("calls")
    .select("recording_path")
    .eq("id", callId)
    .eq("tenant_id", tenant.id)
    .maybeSingle();

  // Either the call is not ours (RLS hid it) or there is no recording.
  // Same response for both — we do not confirm the row exists.
  if (!call?.recording_path || !call.recording_path.startsWith(`${tenant.id}/`)) {
    return { url: null, error: "No recording is available for this call." };
  }

  const { data, error } = await supabase.storage
    .from("recordings")
    .createSignedUrl(call.recording_path, 300); // 5 minutes

  if (error || !data) {
    return { url: null, error: "That recording could not be opened." };
  }

  return { url: data.signedUrl, error: null };
}

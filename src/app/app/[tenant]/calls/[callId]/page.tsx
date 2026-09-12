import Link from "next/link";
import { notFound } from "next/navigation";
import { createTenantClient } from "@/lib/supabase/tenant";
import { requireTenant } from "@/lib/tenant";
import { OUTCOME_META } from "@/lib/outcomes";
import {
  BRIEF_TITLE,
  formatCallDate,
  formatDuration,
  hasBrief,
  parseAnalysis,
  parseTranscript,
} from "@/lib/calls";
import { AudioPlayer } from "@/components/call/audio-player";
import { ScorePanel } from "@/components/call/score-panel";
import { Transcript } from "@/components/call/transcript";
import { TripBrief } from "@/components/call/trip-brief";
import type { RecordingStatus } from "@/lib/recording-retry";
import type { VoiceProvider } from "@/lib/ingest";

/** Keyed by the `voice_provider` enum, so adding a provider is a type error
 *  here until this is updated. That is the point. */
const PROVIDER_LABELS: Record<VoiceProvider, string> = {
  sarvam: "Sarvam",
  retell: "Retell AI",
  vapi: "Vapi",
  elevenlabs: "ElevenLabs",
};

export default async function CallDetailPage(
  props: PageProps<"/app/[tenant]/calls/[callId]">
) {
  const { tenant: slug, callId } = await props.params;
  const { tenant } = await requireTenant(slug);
  const supabase = await createTenantClient(tenant.id);

  const [{ data: call }, { data: lead }] = await Promise.all([
    supabase
      .from("calls")
      .select("*, voice_agents(name, phone_number)")
      .eq("tenant_id", tenant.id)
      .eq("id", callId)
      .maybeSingle(),
    supabase
      .from("leads")
      .select("id")
      .eq("tenant_id", tenant.id)
      .eq("call_id", callId)
      .maybeSingle(),
  ]);

  if (!call) notFound();

  const caller = call.caller_name ?? "Unknown Caller";
  const meta = call.outcome ? OUTCOME_META[call.outcome] : null;
  const analysis = parseAnalysis(call.analysis);
  const turns = parseTranscript(call.transcript);
  const agentName = call.voice_agents?.name ?? "Voice agent";
  // Snapshotted on the row at ingest, not read back off the agent — a call
  // keeps the vertical it was actually scored under.
  const vertical = call.vertical;
  const briefTitle = BRIEF_TITLE[vertical];

  return (
    <section className="panel on call-detail">
      <Link className="call-back" href={`/app/${tenant.slug}/calls`}>
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path d="M19 12H5M11 18l-6-6 6-6" />
        </svg>
        Back to calls
      </Link>

      <header className={`card call-detail-hero ${meta?.cssKey ?? ""}`}>
        <div className="contact-avatar" aria-hidden="true">{call.caller_name ? call.caller_name.split(/\s+/).slice(0, 2).map(word => word[0]).join("") : "?"}</div>

        <div className="call-detail-identity">
          <span className="lab">Call record</span>
          <div className="call-detail-title">
            <h2>{caller}</h2>
            {meta && (
              <span className={`badge ${meta.badge}`}>
                <span className="dot" />
                {meta.label}
              </span>
            )}
          </div>
          <p>
            <span>{call.caller_phone ?? "Caller number not captured"}</span>
            <span className="identity-sep" aria-hidden="true"> · </span>
            <span>{formatCallDate(call.started_at)}</span>
          </p>
        </div>

        <div className="call-detail-duration">
          <span className="lab">Duration</span>
          <strong className="num">{formatDuration(call.duration_seconds)}</strong>
        </div>
      </header>

      <div className="call-detail-grid">
        <main className="call-detail-main">
          <section className="card recording-card" aria-labelledby="recording-title">
            <div className="detail-section-head">
              <div>
                <span className="lab">Recording</span>
                <h3 id="recording-title">Listen to the call</h3>
              </div>
              <span className="card-sub">Private recording</span>
            </div>
            <AudioPlayer tenantSlug={tenant.slug}
              callId={call.id}
              durationSeconds={call.duration_seconds}
              hasRecording={Boolean(call.recording_path)}
              recordingStatus={call.recording_status as RecordingStatus}
            />
          </section>

          <details className="card transcript-card disclosure" open>
            <summary><span>Transcript</span><span className="card-sub">{turns.length} messages</span></summary>
            <div className="disclosure-body">
            <div className="detail-section-head transcript-head sr-only">
              <div>
                <span className="lab">Conversation</span>
                <h3 id="transcript-title">Transcript</h3>
              </div>
              <span className="card-sub">
                {turns.length} {turns.length === 1 ? "turn" : "turns"}
              </span>
            </div>
            <Transcript turns={turns} />
            </div>
          </details>
        </main>

        <aside className="call-detail-aside">
      <ScorePanel
        score={call.lead_score}
        outcome={call.outcome}
        analysis={analysis}
        durationSeconds={call.duration_seconds}
        vertical={vertical}
      />


          <section className="call-detail-brief" aria-labelledby="brief-title">
            <h3 id="brief-title" className="sr-only">{briefTitle}</h3>
            {hasBrief(analysis, vertical) ? (
              <TripBrief
                analysis={analysis}
                vertical={vertical}
                leadHref={
                  lead ? `/app/${tenant.slug}/pipeline?call=${call.id}` : undefined
                }
              />
            ) : (
              <div className="card detail-empty">
                <span className="lab">{briefTitle}</span>
                <b>No details captured</b>
                <p>This call did not produce any requirements.</p>
              </div>
            )}
          </section>

          <details className="card call-facts disclosure"><summary>Call details</summary><div className="disclosure-body">
            <div className="detail-section-head">
              <div>
                <span className="lab">Call information</span>
                <h3 id="facts-title">Details</h3>
              </div>
            </div>
            <dl>
              <div><dt>Caller</dt><dd>{caller}</dd></div>
              <div><dt>Phone</dt><dd>{call.caller_phone ?? "Not captured"}</dd></div>
              <div><dt>Date and time</dt><dd>{formatCallDate(call.started_at)}</dd></div>
              <div><dt>Duration</dt><dd>{formatDuration(call.duration_seconds)}</dd></div>
              <div><dt>Outcome</dt><dd>{meta?.label ?? "Not classified"}</dd></div>
              <div><dt>Handled by</dt><dd>{agentName}</dd></div>
              <div><dt>Provider</dt><dd>{PROVIDER_LABELS[call.provider]}</dd></div>
            </dl>
            </div></details>
        </aside>
      </div>
    </section>
  );
}

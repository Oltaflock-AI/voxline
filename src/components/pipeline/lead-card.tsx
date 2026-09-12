import Link from "next/link";
import type { Database } from "@/lib/supabase/database.types";
import { StageSelect } from "./stage-select";

export type Lead = Database["public"]["Tables"]["leads"]["Row"];

/** One pipeline card. Spec §6.4: name, summary line, tags, and now a stage control. */
export function LeadCard({
  lead,
  tenantSlug,
}: {
  lead: Lead;
  tenantSlug: string;
}) {
  return (
    <div className="lead">
      <div className="lead-identity"><span className="contact-avatar" aria-hidden="true">{lead.name.split(/\s+/).slice(0,2).map(word => word[0]).join("")}</span><b>{lead.name}</b></div>
      {lead.summary && <p>{lead.summary}</p>}
      {lead.tags.filter(tag => tag !== "Inbound call").length > 0 && (
        <div className="lead-tags">
          {lead.tags.filter(tag => tag !== "Inbound call").map((tag) => (
            <span className="tag" key={tag}>
              {tag}
            </span>
          ))}
        </div>
      )}
      <div className="lead-actions">{lead.call_id && <Link className="btn-quiet" href={`/app/${tenantSlug}/calls/${lead.call_id}`}>View call <span aria-hidden="true">↗</span></Link>}
      <StageSelect
        leadId={lead.id}
        currentStage={lead.stage}
        tenantSlug={tenantSlug}
      />
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { STAGES } from "@/lib/stages";
import { LeadCard, type Lead } from "./lead-card";

export function PipelineView({ leads, tenantSlug }: { leads: Lead[]; tenantSlug: string }) {
  const params = useSearchParams();
  const focusedCall = params.get("call");
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("all");
  const [view, setView] = useState<"cards" | "board">("cards");
  const matches = leads.filter(lead => (!focusedCall || lead.call_id === focusedCall) && `${lead.name} ${lead.summary ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  const visible = matches.filter(lead => stage === "all" || lead.stage === stage);
  return <>
    <div className="pipeline-toolbar">
      <label className="workspace-search"><span className="sr-only">Search enquiries</span><input className="input" type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name or destination…" /></label>
      <div className="view-switch" aria-label="Pipeline view"><button aria-pressed={view === "cards"} onClick={() => setView("cards")}>Cards</button><button aria-pressed={view === "board"} onClick={() => setView("board")}>Board</button></div>
    </div>
    <div className="pipeline-stages" aria-label="Filter enquiries by stage"><button className={stage === "all" ? "active" : ""} aria-pressed={stage === "all"} onClick={() => setStage("all")}>All enquiries <span>{matches.length}</span></button>{STAGES.map(item => <button className={stage === item.key ? "active" : ""} aria-pressed={stage === item.key} key={item.key} onClick={() => setStage(item.key)}>{item.title} <span>{matches.filter(lead => lead.stage === item.key).length}</span></button>)}</div>
    {focusedCall && <p className="result-count">Showing the enquiry from this call. <Link href={`/app/${tenantSlug}/pipeline`}>Show all enquiries</Link></p>}
    <div className="sr-only" role="status">{visible.length} enquiries shown</div>
    {view === "cards" ? (visible.length ? <div className="lead-grid">{visible.map(lead => <LeadCard key={lead.id} lead={lead} tenantSlug={tenantSlug} />)}</div> : <div className="card empty"><b>No enquiries here yet</b><p>{query || stage !== "all" ? "Try another search or select a different stage." : "Enquiries from your calls will appear here, ready for follow-up."}</p></div>) : <div className="kanban">{STAGES.filter(item => stage === "all" || item.key === stage).map(item => <section className="col" key={item.key}><div className="col-head"><span className="dot" style={{ background: item.color }} /><b>{item.title}</b><span className="c">{visible.filter(lead => lead.stage === item.key).length}</span></div>{visible.filter(lead => lead.stage === item.key).map(lead => <LeadCard key={lead.id} lead={lead} tenantSlug={tenantSlug} />)}{!visible.some(lead => lead.stage === item.key) && <div className="col-empty">No enquiries yet</div>}</section>)}</div>}
  </>;
}

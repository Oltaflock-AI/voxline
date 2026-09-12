import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";


/**
 * Every agency on the platform.
 *
 * Search is server-side even though the list is short today: it will not stay
 * short, and a filter written in the browser is one that quietly stops working
 * at PostgREST's 1000-row cap — the same failure the Calls tab already had.
 */
export default async function AdminAgenciesPage(
  props: PageProps<"/admin/agencies">
) {
  const { q } = await props.searchParams;
  const search = typeof q === "string" ? q.trim().slice(0, 80) : "";

  const admin = createAdminClient();
  let query = admin
    .from("tenants")
    .select(
      `id, name, slug, status, created_at,
       plans ( name ),
       voice_agents ( id, name, status, phone_number, provider, provider_agent_id ),
       memberships ( user_id )`
    )
    .order("created_at", { ascending: true });

  if (search) {
    const safe = search.replace(/[%_]/g, (c) => `\\${c}`).replace(/[(),*"\\]/g, " ");
    query = query.or(`name.ilike.%${safe}%,slug.ilike.%${safe}%`);
  }

  const { data: tenants } = await query;

  return (
    <>
      <div className="admin-head">
        <div>
          <h1>Agencies</h1>
          <p>One place to look after every client.</p>
        </div>
        <Link className="btn sm" href="/admin/agencies/new">
          New agency
        </Link>
      </div>

      <form className="admin-search" method="get">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          name="q"
          defaultValue={search}
          placeholder="Search by agency name or URL name…"
          aria-label="Search agencies"
        />
        {search && (
          <Link className="btn-ghost sm" href="/admin/agencies">
            Clear
          </Link>
        )}
      </form>

      <div className="agency-grid">
        {(tenants ?? []).map(t => {
          const agents = t.voice_agents ?? [];
          const live = agents.filter(a => a.status === "live");
          const numbers = [...new Set(agents.map(a => a.phone_number).filter(Boolean))];
          const members = t.memberships?.length ?? 0;
          return <article className="card agency-card" key={t.id}>
            <div className="agency-card-top"><span className="agency-avatar" aria-hidden="true">{t.name.split(/\s+/).slice(0,2).map(word => word[0]).join("")}</span><span className={`badge ${live.length ? "ok" : ""}`}>{live.length ? "Taking calls" : agents.length ? "Paused" : "Setup needed"}</span></div>
            <h2><Link href={`/admin/agencies/${t.id}`}>{t.name}</Link></h2>
            <p className="agency-plan">{t.plans?.name ?? "No plan"} plan</p>
            <dl className="agency-facts">
              <div><dt>Voice agents</dt><dd>{agents.length ? `${live.length} active` : "Ready to set up"} {agents.length > 1 && <span>of {agents.length}</span>}</dd></div>
              <div><dt>Phone</dt><dd>{numbers.length === 1 ? numbers[0] : numbers.length ? `${numbers.length} connected numbers` : "Not connected"}</dd></div>
              <div><dt>Client access</dt><dd>{members ? `${members} ${members === 1 ? "member" : "members"}` : "Not set up yet"}</dd></div>
            </dl>
            <div className="agency-actions"><Link className="btn" href={`/app/${t.slug}`}>Open dashboard <span aria-hidden="true">↗</span></Link><Link className="btn-ghost" href={`/admin/agencies/${t.id}`}>Manage</Link></div>
          </article>;
        })}
      </div>
      {!tenants?.length && <div className="card empty"><b>{search ? "No agencies match" : "Your agencies will appear here"}</b><p>{search ? "Try another name or clear your search." : "Add your first agency to get started."}</p></div>}
    </>
  );
}

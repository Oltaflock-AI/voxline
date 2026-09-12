import { createTenantClient } from "@/lib/supabase/tenant";
import { requireTenant, requireUser } from "@/lib/tenant";
import { Logo, WaveLoader } from "@/components/logo";
import { TenantSwitcher } from "@/components/tenant-switcher";
import Link from "next/link";
import { SidebarNav, MobileTabs, TopbarTab } from "@/components/sidebar-nav";
import { UserChip } from "@/components/user-chip";
import { ToastProvider } from "@/components/toast";

/**
 * The portal shell. A SERVER COMPONENT: it does the database work, then hands
 * finished data down to the few Client Components that need interactivity.
 *
 * Everything under /app/[tenant] renders inside this, and the layout does not
 * re-run on navigation between tabs — so these counts are fetched once per
 * tenant, not once per page view.
 *
 * `params` is a Promise in Next.js 16.
 */
export default async function TenantLayout(props: LayoutProps<"/app/[tenant]">) {
  const { tenant: slug } = await props.params;

  await requireUser();
  const { tenant, tenants } = await requireTenant(slug);

  const supabase = await createTenantClient(tenant.id);

  // head:true returns no rows, just the count — we only want the number.
  // Explicit .eq() on tenant_id even though RLS already scopes these:
  // AGENTS.md ground rule, "RLS is the enforcement layer; queries still
  // filter explicitly." Belt and braces, and it keeps the intent readable.
  const [{ count: callCount }, { count: leadCount }, { data: agents }] =
    await Promise.all([
      supabase
        .from("calls")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenant.id),
      supabase
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenant.id),
      // Every agent, not `.limit(1)`. An agency can run several lines — one
      // per property, in Sarthak Singapore's case — and the old query returned
      // an arbitrary one of them with no ORDER BY. It never errored: it just
      // reported "Agent paused" or "Agent live" depending on which row
      // Postgres happened to hand back, which is a worse failure than a crash
      // because nothing anywhere says it happened.
      supabase
        .from("voice_agents")
        .select("status")
        .eq("tenant_id", tenant.id),
    ]);

  // One live agent means the phone is answered, so `some` is the honest
  // predicate for the pill. The count is what makes it legible on an agency
  // with several: "1 of 3 live" tells you something "Agent live" hides.
  const agentList = agents ?? [];
  const liveCount = agentList.filter((a) => a.status === "live").length;
  const agentLive = liveCount > 0;
  const agentStatusLabel =
    agentList.length === 0
      ? "No agent yet"
      : agentList.length === 1
        ? agentLive
          ? "Agent live"
          : "Agent paused"
        : `${liveCount} of ${agentList.length} live`;

  return (
    <ToastProvider>
    <div className="shell">
      <aside className="side">
        <div className="side-top">
          <Logo href={`/app/${tenant.slug}`} size="sm" />
          <TenantSwitcher tenants={tenants} current={tenant} />
        </div>

        <SidebarNav
          tenantSlug={tenant.slug}
          callCount={callCount ?? 0}
          leadCount={leadCount ?? 0}
        />

        <div className="side-foot">
          <UserChip role={tenant.role} isAdmin={tenant.isAdmin} />
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="crumb">
            <h1>{tenant.name}</h1>
            <span className="sep">/</span>
            <TopbarTab />
          </div>

          <div className="topbar-right">
            <div className="status-pill">
              {agentLive && <WaveLoader />}{" "}
              <span>{agentStatusLabel}</span>
            </div>

          </div>
        </header>

        {tenant.isAdmin && <div className="admin-view-banner">
          <strong>Admin view · {tenant.name}</strong>
          <nav aria-label="Admin dashboard navigation">
            <Link className="btn-quiet" href="/admin/agencies">All agencies</Link>
            <Link className="btn-quiet" href={`/admin/agencies/${tenant.id}`}>Manage agency</Link>
          </nav>
        </div>}
        <MobileTabs
          tenantSlug={tenant.slug}
          callCount={callCount ?? 0}
          leadCount={leadCount ?? 0}
        />

        <div className="content">{props.children}</div>
      </div>
    </div>
    </ToastProvider>
  );
}

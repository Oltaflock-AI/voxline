import { createTenantClient } from "@/lib/supabase/tenant";
import { requireTenant } from "@/lib/tenant";
import { PageHeading } from "@/components/page-heading";
import { PipelineView } from "@/components/pipeline/pipeline-view";

/**
 * Trip pipeline — spec §6.4.
 *
 * Phase 1 is "read and move". The board below is the read half. The move half
 * is a Server Action in ./actions.ts — see the TODO there.
 *
 * Spec §6.4 also says drag and drop may be cut for time and replaced with a
 * stage dropdown on the card, but that "Do not ship frozen cards" — a board
 * you cannot move anything on is not an acceptable Phase 1.
 */
export default async function PipelinePage(
  props: PageProps<"/app/[tenant]/pipeline">
) {
  const { tenant: slug } = await props.params;
  const { tenant } = await requireTenant(slug);

  const supabase = await createTenantClient(tenant.id);
  const { data: leads } = await supabase
    .from("leads")
    .select("*")
    .eq("tenant_id", tenant.id)
    // Matches the leads(tenant_id, stage, position) index from spec §5, so
    // Postgres reads this straight off the index without a sort step.
    .order("stage", { ascending: true })
    .order("position", { ascending: true });

  const all = leads ?? [];

  return <section className="panel on">
    <PageHeading title="Trip pipeline" description="Keep every enquiry moving, from first conversation to booked trip." />
    <PipelineView leads={all} tenantSlug={tenant.slug} />
  </section>;
}

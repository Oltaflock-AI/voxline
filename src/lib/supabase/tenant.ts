import "server-only";
import { notFound } from "next/navigation";
import { getUserTenants } from "@/lib/tenant";
import { createClient } from "./server";
import { createAdminClient } from "./admin";

/** Admin dashboard access requires a verified session and database admin role.
 * Callers must still filter every query by this validated tenant ID.
 * Agency members continue using their own session and RLS.
 */
export async function createTenantClient(tenantId: string) {
  const tenant = (await getUserTenants()).find((item) => item.id === tenantId);
  if (!tenant) notFound();
  return tenant.isAdmin ? createAdminClient() : createClient();
}

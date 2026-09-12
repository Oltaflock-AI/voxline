import { createTenantClient } from "@/lib/supabase/tenant";
import type { CallOutcome } from "@/lib/outcomes";

import { OUTCOME_META, OUTCOME_ORDER } from "@/lib/outcomes";
export type { CallOutcome } from "@/lib/outcomes";
export { OUTCOME_META, OUTCOME_ORDER } from "@/lib/outcomes";

export type Kpi = {
  label: string;
  value: string;
  frac?: string;
  delta: string;
  dir: "up" | "down" | "flat";
  /**
   * Why this card shows no verdict. Only read when `dir` is "flat", where it
   * becomes the tooltip on the grey marker. Green and red are `--positive` and
   * `--negative`, so they claim a figure moved in a good or a bad direction;
   * some figures cannot support that claim, and this says which and why.
   */
  neutralWhy?: string;
  note: string;
  spark: number[];
  /** What the sparkline actually plots, as its tooltip. */
  sparkTitle?: string;
  /**
   * ONE supporting figure, as a number and a quiet label.
   *
   * Deliberately capped at one. Two lines of support per card turned the row
   * into something to read rather than something to scan, and the second line
   * was usually either restating the headline ("+0:05 longer per call" under a
   * "+3%" delta) or repeating a neighbouring card ("46 of 96 calls became
   * leads" under a card already showing 46 leads).
   *
   * The bar for what goes here: it must be a fact the agency cannot already
   * see on this card or the one beside it, and one they would act on.
   */
  breakdown?: { value: string; label: string };
};

export type OverviewMetrics = {
  kpis: Kpi[];
  volume: { d: string; v: number; partial?: boolean }[];
  outcomes: { outcome: CallOutcome; label: string; n: number; color: string }[];
  totalCalls: number;
};

const DAY_MS = 86_400_000;

/**
 * Start of the UTC day.
 *
 * setHours() would use whatever timezone the server happens to be in — IST on
 * a laptop in Ahmedabad, UTC on Vercel. That made "Calls handled" read 100 in
 * dev and 96 in production off identical data, because the seven-day window
 * started at a different instant. A metric that changes depending on where the
 * process runs is not a metric.
 *
 * UTC is the fix here but not the final answer: a Miami agency's "today" is
 * not UTC's, so an evening call lands on tomorrow's bar. The real fix is a
 * per-tenant timezone, which the schema does not have yet.
 * OPEN QUESTION FOR KHUSH — see VOXLINE_BUILD_PLAN.md.
 */
function startOfDay(d: Date) {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  );
}

/** YYYY-MM-DD in UTC, matching the `bucket` date the RPC returns. */
function utcDayKey(d: Date) {
  return d.toISOString().slice(0, 10);
}

function fmtDuration(totalSeconds: number) {
  const m = Math.floor(totalSeconds / 60);
  const s = Math.round(totalSeconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function pctDelta(now: number, prev: number) {
  if (prev === 0) return now === 0 ? "0%" : "new";
  const pct = Math.round(((now - prev) / prev) * 100);
  return `${pct >= 0 ? "+" : ""}${pct}%`;
}

type StatRow = {
  bucket: string;
  outcome: CallOutcome | null;
  n: number;
  total_seconds: number;
};

/**
 * Overview metrics for a tenant. Spec §6.2: each figure is computed for the
 * selected range against the previous equal-length range.
 *
 * WHERE THE AGGREGATION HAPPENS (concept #6).
 *
 * This used to pull every raw call row for the last 14 days and count them in
 * JavaScript. That was silently wrong above 1000 calls, because PostgREST caps
 * responses at `max_rows` with no error — and since rows came back
 * oldest-first, the days that vanished were the most recent ones. The volume
 * chart showed 0 calls for today on a tenant with 1,369 of them.
 *
 * Now Postgres does the grouping (see 20260829120000_stats_rpc.sql) and hands
 * back at most 14 days × 4 outcomes = 56 rows. Correct at any volume, and far
 * less data over the wire.
 */
export async function getOverviewMetrics(
  tenantId: string,
  days = 7
): Promise<OverviewMetrics> {
  const supabase = await createTenantClient(tenantId);

  const now = new Date();
  const today = startOfDay(now);
  const rangeStart = new Date(today.getTime() - (days - 1) * DAY_MS);
  const prevStart = new Date(rangeStart.getTime() - days * DAY_MS);

  /**
   * COMPARE ELAPSED TIME, NOT NOMINAL LENGTH.
   *
   * Both windows are seven days on a calendar, but the current one is still
   * running. Read at 08:41 on the seventh day, it holds six days and nine
   * hours of calls, and it was being compared against a previous window that
   * had all seven days in it. Every count-based figure on the dashboard was
   * therefore understated, and by a lot: Blue Harbor's calls read "+32%" when
   * the like-for-like number was +42%. It also got worse the earlier in the
   * day someone looked, so the same week could show a different figure at
   * 9am and at 6pm with no new calls in between.
   *
   * The previous window is cut to the same elapsed length as the current one,
   * so both cover an equal amount of REAL time. `p_to: now` on the current
   * window changes nothing in production, where no call has a start time in
   * the future, but it keeps the two windows defined the same way.
   */
  const elapsedMs = now.getTime() - rangeStart.getTime();
  const prevEnd = new Date(prevStart.getTime() + elapsedMs);

  const [{ data: current, error: curErr }, { data: previous, error: prevErr }] =
    await Promise.all([
      supabase.rpc("call_stats_daily", {
        p_tenant_id: tenantId,
        p_from: rangeStart.toISOString(),
        p_to: now.toISOString(),
      }),
      supabase.rpc("call_stats_daily", {
        p_tenant_id: tenantId,
        p_from: prevStart.toISOString(),
        p_to: prevEnd.toISOString(),
      }),
    ]);

  if (curErr) throw curErr;
  if (prevErr) throw prevErr;

  const rows = (current ?? []) as StatRow[];
  const prevRows = (previous ?? []) as StatRow[];

  const sum = (list: StatRow[], pick: (r: StatRow) => number) =>
    list.reduce((a, r) => a + pick(r), 0);

  // --- daily buckets, for the volume bars and the sparklines ---
  const dayLabels: string[] = [];
  const dayCounts: number[] = [];
  const dayMinutes: number[] = [];
  const dayInquiries: number[] = [];
  const dayAvgMinutes: number[] = [];

  for (let i = 0; i < days; i++) {
    const day = new Date(rangeStart.getTime() + i * DAY_MS);
    const key = utcDayKey(day);
    const dayRows = rows.filter((r) => r.bucket === key);
    // Voicemails are excluded from handle time: a 40-second "leave a message"
    // beep drags the average down and is not a handled call in any useful sense.
    const handledRows = dayRows.filter((r) => r.outcome !== "voicemail");
    const handledN = sum(handledRows, (r) => r.n);

    dayLabels.push(
      day.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })
    );
    dayCounts.push(sum(dayRows, (r) => r.n));
    dayMinutes.push(sum(dayRows, (r) => r.total_seconds) / 60);
    dayInquiries.push(
      sum(
        dayRows.filter((r) => r.outcome === "inquiry_captured"),
        (r) => r.n
      )
    );
    dayAvgMinutes.push(
      handledN ? sum(handledRows, (r) => r.total_seconds) / handledN / 60 : 0
    );
  }

  // --- outcomes ---
  //
  // The enum covers both verticals, so a travel agency would otherwise see
  // "Site visit booked 0 · 0%" and "Transferred 0 · 0%" on every Overview
  // forever, and a real-estate one would see "Quote requested 0". Rows with no
  // calls behind them are dropped — but only once something else has a count,
  // so a brand-new agency still sees the full breakdown at zero rather than a
  // blank panel.
  const allOutcomes = OUTCOME_ORDER.map((outcome) => ({
    outcome,
    label: OUTCOME_META[outcome].label,
    color: OUTCOME_META[outcome].color,
    n: sum(
      rows.filter((r) => r.outcome === outcome),
      (r) => r.n
    ),
  }));
  const withCalls = allOutcomes.filter((o) => o.n > 0);
  const outcomeCounts = withCalls.length > 0 ? withCalls : allOutcomes;

  // --- KPI 1: calls handled ---
  const calls = sum(rows, (r) => r.n);
  const prevCalls = sum(prevRows, (r) => r.n);

  // --- KPI 2: trip inquiries ---
  const inquiries = sum(
    rows.filter((r) => r.outcome === "inquiry_captured"),
    (r) => r.n
  );
  const prevInquiries = sum(
    prevRows.filter((r) => r.outcome === "inquiry_captured"),
    (r) => r.n
  );

  // --- KPI 3: average handle time ---
  const handled = rows.filter((r) => r.outcome !== "voicemail");
  const prevHandled = prevRows.filter((r) => r.outcome !== "voicemail");
  const handledN = sum(handled, (r) => r.n);
  const prevHandledN = sum(prevHandled, (r) => r.n);
  const avg = handledN ? sum(handled, (r) => r.total_seconds) / handledN : 0;
  const prevAvg = prevHandledN
    ? sum(prevHandled, (r) => r.total_seconds) / prevHandledN
    : 0;

  // --- breakdown figures for the KPI sub-lines ---
  // The voicemail count and the absolute change in handle time both used to
  // live here, as second breakdown lines. They are gone because each card now
  // carries one figure: the voicemail total is already on the Outcomes panel
  // below, and the absolute change was the headline percentage restated in
  // other units.
  const quotes = sum(
    rows.filter((r) => r.outcome === "quote_requested"),
    (r) => r.n
  );
  // Deliberately NOT reporting an "answered" count. It would have to be
  // `calls - voicemails`, and `not_a_fit` carries two different things: a real
  // person who was not a fit, AND a call that never connected at all (see the
  // outcome mapping in lib/providers/sarvam.ts). Counting both as answered
  // would overstate how many callers the agent actually reached, and the
  // schema has no way to separate them.
  const leads = inquiries + quotes;
  // Both outcomes that create a lead, over everything that rang. This is the
  // number a travel agency would actually put in front of its owner.
  const totalTalkSeconds = sum(rows, (r) => r.total_seconds);


  // --- KPI 4: minutes used against the plan quota ---
  const { data: usage } = await supabase
    .from("usage_periods")
    .select("minutes_used, period_end")
    .eq("tenant_id", tenantId)
    .order("period_start", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: tenantPlan } = await supabase
    .from("tenants")
    .select("plans ( included_minutes )")
    .eq("id", tenantId)
    .maybeSingle();

  const included = tenantPlan?.plans?.included_minutes ?? null;
  const minutesUsed = Math.round(Number(usage?.minutes_used ?? 0));

  // Cumulative, because a usage bar that goes down mid-period is a lie.
  let running = 0;
  const minutesSpark = dayMinutes.map((m) => (running += m));

  /**
   * Sparklines show COMPLETE days only.
   *
   * The big volume chart can afford to draw today hatched and write "so far"
   * under it. A 84x28px sparkline cannot explain anything, so a final point
   * holding a few hours of calls just draws a cliff, and the card then shows a
   * green "+42%" beside a line that appears to be falling off a table. The
   * cliff is an artefact of the clock, not a change in the business.
   *
   * What is left is still a real trend and can still slope down: this window
   * genuinely starts at 18 and 20 calls and settles at 13. A week can be well
   * ahead of the one before it and still be easing off day to day. The two
   * answer different questions, which is why the sparkline carries a title
   * saying which one it answers.
   */
  const trim = <T,>(series: T[]) => series.slice(0, -1);
  // Kept short deliberately. The tooltip is rendered inside the card, which
  // clips its overflow, so a paragraph here would be cut off rather than read.
  const SPARK_TITLE = `Calls per day, complete days only. The % above compares whole periods, not days.`;

  const kpis: Kpi[] = [
    {
      label: "Calls handled",
      value: calls.toLocaleString(),
      delta: pctDelta(calls, prevCalls),
      dir: calls >= prevCalls ? "up" : "down",
      note: `vs previous ${days} days`,
      spark: trim(dayCounts),
      sparkTitle: SPARK_TITLE,
      breakdown: { value: leads.toLocaleString(), label: "became leads" },
    },
    {
      label: "Trip inquiries",
      value: inquiries.toLocaleString(),
      delta: pctDelta(inquiries, prevInquiries),
      dir: inquiries >= prevInquiries ? "up" : "down",
      note: `vs previous ${days} days`,
      spark: trim(dayInquiries),
      sparkTitle: SPARK_TITLE.replace("Calls per day", "Enquiries per day"),
      // "more asked for a quote" read as a week-on-week increase, which is
      // what the row above it means. These are DIFFERENT PEOPLE: a call
      // carries exactly one outcome, so the 17 who asked for a quote are not
      // among the 29 who left an enquiry. "other callers" says that.
      breakdown: {
        value: quotes.toLocaleString(),
        label: "other callers asked for a quote",
      },
    },
    {
      label: "Avg handle time",
      value: fmtDuration(avg),
      // A percentage, like the two cards to its left, so the four second rows
      // can be read against each other at a glance. This used to be "+0:05",
      // a duration sitting in the same slot as two percentages, which made the
      // row impossible to compare across cards.
      delta: pctDelta(avg, prevAvg),
      // Stays grey on purpose, and is the answer to "why is this one not
      // green": green here is `--positive`, so it is a verdict, not an arrow.
      // A longer call often means the agent got further into qualifying the
      // caller, and a much longer one means it got stuck. Neither reading is
      // safe to assert from the number alone, so the card reports the movement
      // and declines the verdict. The flat mark and its tooltip say so.
      dir: "flat",
      neutralWhy:
        "No colour on purpose: a longer call can mean better qualifying, or a " +
        "caller going in circles.",
      note: `vs previous ${days} days`,
      spark: trim(dayAvgMinutes),
      sparkTitle: SPARK_TITLE.replace("Calls per day", "Average handle time per day"),
      // The seconds the headline percentage stands for, then the workload the
      // average is drawn from. Total talk time is the useful complement to an
      // average, and the daily stats RPC returns no per-call maximum to report
      // a spread from.
      breakdown: {
        value: `${Math.round(totalTalkSeconds / 60).toLocaleString()}m`,
        label: "of talk time handled",
      },
    },
    {
      label: "Minutes used",
      value: minutesUsed.toLocaleString(),
      frac: included ? `/ ${included.toLocaleString()}` : undefined,
      delta: included
        ? `${Math.round((minutesUsed / included) * 100)}% of plan`
        : "no plan",
      dir: "flat",
      neutralWhy:
        "How much of the plan is used so far, not a change on last week.",
      note: usage?.period_end
        ? `resets ${new Date(usage.period_end).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            timeZone: "UTC",
          })}`
        : "current period",
      spark: trim(minutesSpark),
      sparkTitle: `Minutes used so far this period, day by day.`,
      breakdown: included
        ? {
            value: Math.max(0, included - minutesUsed).toLocaleString(),
            label: "minutes left this period",
          }
        : undefined,
    },
  ];

  return {
    kpis,
    // The last bucket is today, which is still filling up. Flagged rather
    // than hidden: an agency wants to see today, but a bar holding four hours
    // of calls next to six bars holding a full day each reads as a collapse in
    // volume unless the chart says otherwise.
    volume: dayLabels.map((d, i) => ({
      d,
      v: dayCounts[i],
      partial: i === dayLabels.length - 1,
    })),
    outcomes: outcomeCounts,
    totalCalls: calls,
  };
}

/**
 * All-time outcome totals for the Calls tab filter chips.
 *
 * Also an RPC, and for the same reason: the previous version selected every
 * call row for the tenant just to count them, so the chips silently capped at
 * 1000 and disagreed with the sidebar count on the same screen.
 */
export async function getOutcomeCounts(
  tenantId: string,
  voiceAgentId?: string | null
): Promise<Record<string, number>> {
  const supabase = await createTenantClient(tenantId);
  const { data, error } = await supabase.rpc("call_outcome_counts", {
    p_tenant_id: tenantId,
    // Omitted rather than passed as null, because the generated Args type
    // makes it optional (the SQL default supplies the null). The chips must be
    // scoped the same way the list below them is, or one screen shows two
    // different totals for the same thing.
    ...(voiceAgentId ? { p_voice_agent_id: voiceAgentId } : {}),
  });
  if (error) throw error;

  const counts: Record<string, number> = { all: 0 };
  for (const row of (data ?? []) as { outcome: CallOutcome | null; n: number }[]) {
    if (row.outcome) counts[row.outcome] = Number(row.n);
    counts.all += Number(row.n);
  }
  return counts;
}

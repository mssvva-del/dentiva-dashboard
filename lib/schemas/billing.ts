import { z } from "zod";

/** Matches app/schemas/billing.py (Phase D). All money is integer cents. */

export const PlanSchema = z.object({
  key: z.string(),
  name: z.string(),
  monthly_price_cents: z.number(),
  annual_total_cents: z.number(),
  annual_monthly_equivalent_cents: z.number(),
  included_minutes: z.number(),
  overage_cents_per_min: z.number(),
  per_location: z.boolean(),
});
export type Plan = z.infer<typeof PlanSchema>;
export const PlansResponseSchema = z.array(PlanSchema);

export const UsageSchema = z.object({
  period_start: z.string().nullable(),
  period_end: z.string().nullable(),
  minutes_used: z.number(),
  included_minutes: z.number(),
  calls_count: z.number(),
  sms_count: z.number(),
  overage_minutes: z.number(),
  overage_cents: z.number(),
});

export const InvoiceSchema = z.object({
  id: z.string(),
  amount_cents: z.number(),
  status: z.string(),
  period_start: z.string().nullable(),
  period_end: z.string().nullable(),
  paid_at: z.string().nullable(),
  created_at: z.string(),
  // Optional, not just nullable: invoices recorded before these were stored come
  // back without the keys at all, and a stricter schema throws and blanks the
  // whole billing page over a missing receipt link.
  hosted_invoice_url: z.string().nullable().optional(),
  invoice_pdf_url: z.string().nullable().optional(),
});

export const BillingSummarySchema = z.object({
  plan: z.string().nullable(),
  plan_name: z.string().nullable(),
  status: z.string().nullable(),
  billing_cycle: z.string().nullable(),
  mrr_cents: z.number(),
  included_minutes: z.number(),
  usage: UsageSchema,
  invoices: z.array(InvoiceSchema),
  // Live Stripe with a full catalog. Absent on an older backend → not live.
  self_serve: z.boolean().optional(),
  // Absent on an older backend → no cancel/switch controls, as before.
  cancel_at_period_end: z.boolean().optional(),
  current_period_end: z.string().nullable().optional(),
  can_manage: z.boolean().optional(),
});
export type BillingSummary = z.infer<typeof BillingSummarySchema>;

export const SubscriptionStateSchema = z.object({
  plan: z.string(),
  billing_cycle: z.string(),
  status: z.string(),
  cancel_at_period_end: z.boolean(),
  current_period_end: z.string().nullable(),
});
export type SubscriptionState = z.infer<typeof SubscriptionStateSchema>;

export type BillingCycle = "monthly" | "annual";

/** What the owner agrees to before we switch the plan. Says when money moves. */
export function switchPlanTerms(
  plan: Pick<Plan, "included_minutes" | "monthly_price_cents" | "annual_total_cents">,
  to: BillingCycle,
  now: { status: string | null; billing_cycle: string | null },
): string {
  const price = to === "annual"
    ? `${fmtCents(plan.annual_total_cents)} a year`
    : `${fmtCents(plan.monthly_price_cents)} a month`;
  const start = `You get ${plan.included_minutes} minutes a month for ${price}.`;
  if (now.status === "trialing") {
    return `${start} Your free days stay as they are, and nothing is charged until they end.`;
  }
  if (now.billing_cycle !== to) {
    return `${start} Your card is charged today for the new ${to === "annual" ? "year" : "month"}, minus what is left of the period you already paid for.`;
  }
  return `${start} It starts right away. The price difference for the rest of this period is added to, or taken off, your next invoice.`;
}

export const CheckoutResponseSchema = z.object({ url: z.string() });

/** Format cents → "$1,234.56" (or "$149" when whole dollars).
 *
 *  PINNED to en-US, not the viewer's locale. These are US dollars billed to US
 *  dental practices, and an unpinned toLocaleString renders them in whatever
 *  language the browser happens to be set to — a Russian-locale browser showed
 *  "$1 234,56", which to an American reader is either a different number or a
 *  broken page. The money does not change because of who is looking at it.
 */
export function fmtCents(cents: number): string {
  const dollars = cents / 100;
  return dollars % 1 === 0
    ? `$${dollars.toLocaleString("en-US")}`
    : `$${dollars.toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
}

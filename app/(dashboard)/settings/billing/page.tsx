"use client";

/**
 * Billing page (Platform Iter 1, Phase D).
 *
 * Wrapped in RequirePermission(VIEW_BILLING) so only manager+ see it; the
 * "Choose / change plan" actions are additionally gated by MANAGE_BILLING (owner)
 * via <Can>. Everything is re-enforced server-side. Until Stripe keys are wired,
 * checkout returns a friendly "set up by your Dentovox contact" message.
 *
 * With a live subscription (can_manage) the owner switches or cancels here and
 * confirms in a dialog; without one, choosing a plan opens Stripe Checkout.
 */

import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { LoadingState, ErrorState } from "@/components/features/page-states";
import { RequirePermission, Can } from "@/components/auth/can";
import { PERM } from "@/lib/schemas/me";
import { fmtCents, switchPlanTerms, type Plan } from "@/lib/schemas/billing";
import {
  useBillingSummary, useManagePlan, usePlans, useStartCheckout, useTrial,
} from "@/lib/hooks/use-billing";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { MetaPixelEvent } from "@/components/analytics/meta-pixel";

export default function BillingPage() {
  return (
    <RequirePermission permission={PERM.VIEW_BILLING}>
      <Billing />
    </RequirePermission>
  );
}

function Billing() {
  const summary = useBillingSummary();
  const plans = usePlans();
  const checkout = useStartCheckout();
  const manage = useManagePlan();
  const [switchTo, setSwitchTo] = useState<Plan | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [pickedCycle, setCycle] = useState<"monthly" | "annual" | null>(null);
  // Partner brochure codes ("Dentlot", "DentalLab") → the long trial (60 days).
  const [promo, setPromo] = useState("");
  const trial = useTrial();
  // Back from Stripe Checkout. The session id doubles as the event id, so the
  // same trial reported later from the server is counted once.
  const [back] = useState(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search));
  const checkoutSession = back?.get("checkout") === "success" ? back.get("session_id") ?? "ok" : null;

  if (summary.isLoading) return <LoadingState label="Loading billing…" />;
  if (summary.isError) return <ErrorState onRetry={() => summary.refetch()} />;

  const s = summary.data!;
  const u = s.usage;
  // Opens on what they pay today, so "current plan" is visible without a click.
  const cycle = pickedCycle ?? (s.can_manage && s.billing_cycle === "annual" ? "annual" : "monthly");
  const endsOn = s.current_period_end
    ? new Date(s.current_period_end).toLocaleDateString("en-US", {
        month: "long", day: "numeric", year: "numeric" })
    : null;
  const until = endsOn ?? (s.status === "trialing" ? "your free days end" : "the end of the period you paid for");
  const pct = u.included_minutes > 0
    ? Math.min(100, Math.round((u.minutes_used / u.included_minutes) * 100))
    : 0;
  const over = u.minutes_used > u.included_minutes;

  return (
    <div className="space-y-6">
      <MetaPixelEvent
        event="StartTrial"
        params={TRIAL_PARAMS}
        eventId={checkoutSession ?? undefined}
        onceKey={checkoutSession ? `dvx_trial_${checkoutSession}` : undefined}
        when={!!checkoutSession}
      />
      <PageHeader title="Billing" subtitle="Your plan, usage, and invoices." />

      {/* Current plan + usage */}
      <Card>
        <CardHeader>
          <CardTitle>Current plan</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {s.plan ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-lg font-semibold text-foreground">{s.plan_name}</span>
              <StatusPill status={s.status ?? "—"} />
              <span className="text-sm text-muted-foreground">
                {s.billing_cycle === "annual" ? "Annual billing" : "Monthly billing"} ·{" "}
                {fmtCents(s.mrr_cents)}/mo
              </span>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No plan yet — choose one below to go live on a paid plan.
            </p>
          )}

          {s.can_manage && s.cancel_at_period_end && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <span>
                Your plan is cancelled and works until {until}. You won&apos;t be charged
                again. Turn off call forwarding before then so callers reach your desk.
              </span>
              <Can permission={PERM.MANAGE_BILLING}>
                <Button disabled={manage.isPending} onClick={() => manage.mutate({ do: "resume" })}>
                  Keep my plan
                </Button>
              </Can>
            </div>
          )}

          {/* Usage bar */}
          <div>
            <div className="mb-1 flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Minutes this period</span>
              <span className="font-medium tabular-nums">
                {Math.round(u.minutes_used)} / {u.included_minutes}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-gray-100">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${pct}%`,
                  background: over ? "#DC2626" : "linear-gradient(90deg,#00897B,#4DB6AC)",
                }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
              <span>{u.calls_count} calls · {u.sms_count} texts</span>
              {over && (
                <span className="font-medium text-red-600">
                  Overage: {Math.ceil(u.overage_minutes)} min · {fmtCents(u.overage_cents)}
                </span>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Plan picker — changing plans is owner-only */}
      <Can permission={PERM.MANAGE_BILLING}>
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>{s.plan ? "Change plan" : "Choose a plan"}</CardTitle>
              <div className="flex rounded-lg border border-gray-200 p-0.5 text-xs">
                {(["monthly", "annual"] as const).map((c) => (
                  <button
                    key={c}
                    onClick={() => setCycle(c)}
                    className={[
                      "rounded-md px-3 py-1 font-medium capitalize transition-colors",
                      cycle === c ? "bg-teal text-white" : "text-muted-foreground",
                    ].join(" ")}
                  >
                    {c}
                    {c === "annual" ? " (-10%)" : ""}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {/* Honest pilot notice — shown only while self-serve checkout isn't
                live, instead of letting every button dead-end in a toast. */}
            {!s.self_serve && (
              <p className="mb-4 rounded-md bg-gray-50 p-3 text-sm text-gray-600">
                During the pilot, plans are set up personally by your Dentovox
                contact — pick one below and we&apos;ll take care of the rest.
                Self-serve checkout is coming soon.
              </p>
            )}
            {!s.can_manage && <label className="mb-4 flex max-w-sm flex-col gap-1 text-sm">
              <span className="font-medium text-foreground">Promo code (optional)</span>
              <input
                value={promo}
                onChange={(e) => setPromo(e.target.value)}
                placeholder="From a partner brochure"
                className="rounded-lg border border-gray-200 px-3 py-1.5"
              />
              <span className="text-xs text-muted-foreground">
                {trial.days === trial.partnerDays
                  ? `Your first ${trial.label} are free${trial.offerEnds ? " — Black Friday offer, start by Nov 30" : ""}.`
                  : `Your first ${trial.label} are free — ${trial.partnerDays} days with a partner code.`}{" "}
                Your card is charged only after the free days end.
              </span>
            </label>}
            {plans.isLoading ? (
              <LoadingState label="Loading plans…" />
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                {(plans.data ?? []).map((p) => (
                  <PlanCard
                    key={p.key}
                    plan={p}
                    cycle={cycle}
                    current={s.plan === p.key && (!s.can_manage || s.billing_cycle === cycle)}
                    pending={checkout.isPending || manage.isPending
                      || !!(s.can_manage && s.cancel_at_period_end)}
                    onChoose={() =>
                      s.can_manage
                        ? setSwitchTo(p)
                        : checkout.mutate({
                            plan: p.key,
                            billing_cycle: cycle,
                            promo_code: promo.trim() || undefined,
                          })
                    }
                  />
                ))}
              </div>
            )}
            {s.can_manage && !s.cancel_at_period_end && (
              <button
                type="button"
                className="mt-4 text-sm text-muted-foreground underline hover:text-foreground"
                onClick={() => setCancelling(true)}
              >
                Cancel plan
              </button>
            )}
          </CardContent>
        </Card>
        <ConfirmDialog
          open={!!switchTo}
          onOpenChange={(o) => !o && setSwitchTo(null)}
          title={switchTo ? `Switch to ${switchTo.name}?` : ""}
          description={switchTo ? switchPlanTerms(switchTo, cycle, {
            status: s.status, billing_cycle: s.billing_cycle }) : ""}
          confirmLabel="Switch plan"
          cancelLabel="Keep current plan"
          pending={manage.isPending}
          onConfirm={() => switchTo && manage.mutate(
            { do: "switch", plan: switchTo.key, billing_cycle: cycle },
            { onSettled: () => setSwitchTo(null) })}
        />
        <ConfirmDialog
          open={cancelling}
          onOpenChange={setCancelling}
          title="Cancel your plan?"
          description={`Everything keeps working until ${until}, and your card isn't charged again. Turn off call forwarding before then, or callers won't reach your desk. You can change your mind here until that date.`}
          confirmLabel="Cancel plan"
          cancelLabel="Keep my plan"
          destructive
          pending={manage.isPending}
          onConfirm={() => manage.mutate({ do: "cancel" }, { onSettled: () => setCancelling(false) })}
        />
      </Can>

      {/* Invoices */}
      <Card>
        <CardHeader>
          <CardTitle>Invoices</CardTitle>
        </CardHeader>
        <CardContent>
          {s.invoices.length === 0 ? (
            <p className="text-sm text-muted-foreground">No invoices yet.</p>
          ) : (
            <div className="divide-y divide-gray-100">
              {s.invoices.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span>{new Date(inv.created_at).toLocaleDateString()}</span>
                  <span className="tabular-nums">{fmtCents(inv.amount_cents)}</span>
                  <StatusPill status={inv.status} />
                  {/* The practice has a bookkeeper, and a row of date+amount is
                      not something they can file. Absent on older invoices —
                      show nothing rather than a link that goes nowhere. */}
                  {inv.invoice_pdf_url || inv.hosted_invoice_url ? (
                    <a
                      href={inv.invoice_pdf_url ?? inv.hosted_invoice_url ?? "#"}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-medium hover:bg-gray-50"
                    >
                      Receipt
                    </a>
                  ) : (
                    <span className="w-[62px]" aria-hidden />
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

const TRIAL_PARAMS = { value: 0, currency: "USD" };

function PlanCard({
  plan, cycle, current, pending, onChoose,
}: {
  plan: Plan;
  cycle: "monthly" | "annual";
  current: boolean;
  pending: boolean;
  onChoose: () => void;
}) {
  const priceCents =
    cycle === "annual" ? plan.annual_monthly_equivalent_cents : plan.monthly_price_cents;
  return (
    <div
      className={[
        "rounded-xl border p-4",
        current ? "border-teal bg-teal/5" : "border-gray-200",
      ].join(" ")}
    >
      <p className="font-semibold text-foreground">{plan.name}</p>
      <p className="mt-1 text-2xl font-semibold text-foreground">
        {fmtCents(priceCents)}
        <span className="text-sm font-normal text-muted-foreground">/mo</span>
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        {plan.included_minutes} min · {fmtCents(plan.overage_cents_per_min)}/min overage
        {plan.per_location ? " · per location" : ""}
      </p>
      <Button
        className="mt-3 w-full"
        variant={current ? "outline" : "default"}
        disabled={current || pending}
        onClick={onChoose}
      >
        {current ? "Current plan" : "Choose"}
      </Button>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const ok = ["active", "paid", "pilot", "trialing"].includes(status);
  const warn = ["past_due", "open"].includes(status);
  const bg = ok ? "#E0F2F1" : warn ? "#FEF3C7" : "#F3F4F6";
  const fg = ok ? "#00897B" : warn ? "#B7791F" : "#6B7280";
  return (
    <span
      className="rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize"
      style={{ background: bg, color: fg }}
    >
      {status.replace("_", " ")}
    </span>
  );
}

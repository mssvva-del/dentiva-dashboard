import { describe, expect, it } from "vitest";
import { BillingSummarySchema, switchPlanTerms } from "@/lib/schemas/billing";
import { setupUnfinished } from "@/lib/schemas/onboarding";

const plan = { included_minutes: 650, monthly_price_cents: 49900, annual_total_cents: 538920 };

describe("switching a plan says when money moves", () => {
  it("nothing now during the free days", () => {
    const t = switchPlanTerms(plan, "annual", { status: "trialing", billing_cycle: "monthly" });
    expect(t).toContain("$5,389.20 a year");
    expect(t).toContain("nothing is charged until they end");
  });
  it("today when the billing cycle changes", () => {
    const t = switchPlanTerms(plan, "annual", { status: "active", billing_cycle: "monthly" });
    expect(t).toContain("charged today for the new year");
  });
  it("on the next invoice otherwise", () => {
    const t = switchPlanTerms(plan, "monthly", { status: "active", billing_cycle: "monthly" });
    expect(t).toContain("$499 a month");
    expect(t).toContain("next invoice");
  });
});

describe("who still has setup to do", () => {
  it.each([
    ["onboarding", false, true], ["trial", false, true], ["pilot", false, true],
    ["trial", true, false], ["active", true, false], ["suspended", false, false],
  ])("%s, complete=%s", (status, complete, expected) => {
    expect(setupUnfinished({ status, complete })).toBe(expected);
  });
});

it("a summary from a backend without the new fields still parses", () => {
  const usage = { period_start: null, period_end: null, minutes_used: 0, included_minutes: 400,
    calls_count: 0, sms_count: 0, overage_minutes: 0, overage_cents: 0 };
  const s = BillingSummarySchema.parse({ plan: null, plan_name: null, status: null,
    billing_cycle: null, mrr_cents: 0, included_minutes: 400, usage, invoices: [] });
  expect(s.can_manage).toBeUndefined();
});

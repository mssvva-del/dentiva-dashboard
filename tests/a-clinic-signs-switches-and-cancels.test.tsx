/**
 * Clicks through the three things a clinic does on its own: sign the agreement to
 * get its number, switch plans, and cancel. The server is a stub; what is under
 * test is that the screen asks first, sends the right thing, and says what happened.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";

const router = { push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/" }));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ getToken: async () => "t", isLoaded: true, isSignedIn: true }),
  useUser: () => ({ user: null, isLoaded: true }),
  useClerk: () => ({ signOut: vi.fn() }),
}));

import BillingPage from "@/app/(dashboard)/settings/billing/page";
import OnboardingPage from "@/app/onboarding/page";

const me = { id: "u", email: "o@x.test", is_internal: false, practice_id: "p", role: "owner",
  staff_role: null, permissions: ["view_billing", "manage_billing", "manage_settings"] };
const plan = (key: string, name: string, cents: number) => ({ key, name, monthly_price_cents: cents,
  annual_monthly_equivalent_cents: cents * 0.9, annual_total_cents: cents * 10.8,
  included_minutes: 650, overage_cents_per_min: 60, per_location: false });

let sent: { path: string; body: unknown }[];
let summary: Record<string, unknown>;
let setup: Record<string, unknown>;
let signed: boolean;

function reply(path: string, body: unknown): [number, unknown] {
  if (path === "/api/me") return [200, me];
  if (path === "/api/billing/summary") return [200, summary];
  if (path === "/api/billing/plans") {
    return [200, [plan("overflow", "Overflow", 29900), plan("front_desk", "Front Desk", 49900)]];
  }
  if (path === "/api/billing/cancel") summary = { ...summary, cancel_at_period_end: true };
  if (path === "/api/billing/resume") summary = { ...summary, cancel_at_period_end: false };
  if (path === "/api/billing/change-plan") summary = { ...summary, ...(body as object) };
  if (path.startsWith("/api/billing/") && path !== "/api/billing/trial") return [200, summary];
  if (path === "/api/onboarding/state" || path === "/api/onboarding") return [200, setup];
  if (path === "/api/onboarding/baa") return [200, { version: "1", text: "AGREEMENT", accepted: signed }];
  if (path === "/api/onboarding/baa/accept") {
    signed = true; setup = { ...setup, status: "trial" };
    return [200, setup];
  }
  if (path === "/api/onboarding/phone/provision") {
    return signed ? [200, { ...setup, ai_phone_number: "+13185550100" }]
      : [403, { detail: "Sign the Terms & BAA first." }];
  }
  return [404, { detail: `not stubbed: ${path}` }];
}

beforeEach(() => {
  sent = []; signed = false;
  summary = { plan: "overflow", plan_name: "Overflow", status: "active", billing_cycle: "monthly",
    mrr_cents: 29900, included_minutes: 400, invoices: [], self_serve: true, can_manage: true,
    cancel_at_period_end: false, current_period_end: "2027-01-15T12:00:00Z",
    usage: { period_start: null, period_end: null, minutes_used: 0, included_minutes: 400,
      calls_count: 0, sms_count: 0, overage_minutes: 0, overage_cents: 0 } };
  setup = { practice_id: "p", status: "onboarding", onboarding_step: 3, complete: false, name: "C",
    address: null, timezone: "America/New_York", business_hours: {}, phone_number: "+13185550111",
    pms_system: "none", languages_enabled: ["en"], agent_settings: null, billing_deferred: true };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (init?.method && init.method !== "GET") sent.push({ path, body });
    const [status, json] = reply(path, body);
    return new Response(JSON.stringify(json), { status });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const show = (ui: ReactElement) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {ui}
  </QueryClientProvider>);
const button = (name: string | RegExp) => screen.findByRole("button", { name });

it("cancels only after a confirmation, and can be undone", async () => {
  show(<BillingPage />);
  fireEvent.click(await button("Cancel plan"));
  expect(await screen.findByText(/keeps working until January 15, 2027/)).toBeTruthy();
  expect(sent).toEqual([]);
  fireEvent.click(await button("Cancel plan"));
  await screen.findByText(/Your plan is cancelled and works until January 15, 2027/);
  fireEvent.click(await button("Keep my plan"));
  await waitFor(() => expect(sent.map((s) => s.path)).toEqual(
    ["/api/billing/cancel", "/api/billing/resume"]));
});

it("switches the live plan instead of opening a second checkout", async () => {
  show(<BillingPage />);
  await screen.findByText("Front Desk");
  const choose = screen.getAllByRole("button").filter((b) => /choose|select|switch/i.test(b.textContent ?? ""));
  fireEvent.click(choose[choose.length - 1]!);
  await screen.findByText(/650 minutes a month for \$499 a month/);
  expect(sent).toEqual([]);
  fireEvent.click(await button("Switch plan"));
  await waitFor(() => expect(sent).toEqual([
    { path: "/api/billing/change-plan", body: { plan: "front_desk", billing_cycle: "monthly" } }]));
});

it("asks for the signature before the number, then gets the number", async () => {
  show(<OnboardingPage />);
  await screen.findByText("AGREEMENT");
  fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Jane Doe" } });
  fireEvent.change(screen.getByLabelText("Title / role"), { target: { value: "Owner" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(await button(/Accept/));
  await screen.findAllByText(/318\D*555\D*0100/);
  expect(sent.map((s) => s.path).filter((p) => p !== "/api/onboarding/source")).toEqual([
    "/api/onboarding/phone/provision", "/api/onboarding/baa/accept", "/api/onboarding/phone/provision"]);
});

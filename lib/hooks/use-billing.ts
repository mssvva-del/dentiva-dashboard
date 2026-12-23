"use client";

import { useAuth } from "@clerk/nextjs";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { billingApi } from "@/lib/api/endpoints";
import { showToast } from "@/lib/toast";
import { ApiError, apiErrorDetail } from "@/lib/api/client";
import type { BillingSummary, Plan } from "@/lib/schemas/billing";

/** Billing hooks (Phase D). Server enforces VIEW_BILLING / MANAGE_BILLING. */
export function useBillingSummary() {
  const { getToken } = useAuth();
  return useQuery<BillingSummary>({
    queryKey: ["billing", "summary"],
    queryFn: async () => billingApi.summary(await getToken()),
    staleTime: 60_000,
  });
}

/** "2 months" during Black Friday, otherwise "30 days". */
export function trialLabel(days: number) {
  return days === 60 ? "2 months" : `${days} days`;
}

export function useTrial() {
  const { getToken } = useAuth();
  const q = useQuery({
    queryKey: ["billing", "trial"],
    queryFn: async () => billingApi.trial(await getToken()),
    staleTime: 10 * 60_000,
  });
  const days = q.data?.days ?? 30;
  return { days, label: trialLabel(days), partnerDays: q.data?.partner_days ?? 60,
           offerEnds: q.data?.offer_ends ?? null };
}

export function usePlans() {
  const { getToken } = useAuth();
  return useQuery<Plan[]>({
    queryKey: ["billing", "plans"],
    queryFn: async () => billingApi.plans(await getToken()),
    staleTime: 10 * 60_000,
  });
}

/**
 * Start Stripe Checkout. On success we redirect to the hosted URL. Until Stripe
 * keys are configured the backend returns 503 — we surface a clear message
 * rather than a generic error (Iter 1: billing set up by the Dentovox contact).
 */
export function useStartCheckout() {
  const { getToken } = useAuth();
  return useMutation({
    mutationFn: async (v: { plan: string; billing_cycle: "monthly" | "annual"; promo_code?: string }) =>
      billingApi.checkout(v, await getToken()),
    onSuccess: (res) => {
      if (res.url) window.location.href = res.url;
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 422) {
        showToast.error("That promo code isn't valid.");
      } else if (e instanceof ApiError && e.status === 409) {
        // Several different refusals share 409; the server says which one this is.
        showToast.error(apiErrorDetail(e) || "That plan isn't available right now.");
      } else if (e instanceof ApiError && e.status === 503) {
        showToast.info(
          "Billing isn't set up yet — your Dentovox contact will handle your plan.",
        );
      } else {
        showToast.error("Couldn't start checkout. Please try again.");
      }
    },
  });
}

/** The owner's own controls: switch plan, cancel, undo. Nothing here is optimistic;
 *  it is money, so the page shows a change only once the server confirms it. */
export function useManagePlan() {
  const { getToken } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (
      v: { do: "cancel" | "resume" } | { do: "switch"; plan: string; billing_cycle: "monthly" | "annual" },
    ) => {
      const token = await getToken();
      if (v.do === "switch") {
        return billingApi.changePlan({ plan: v.plan, billing_cycle: v.billing_cycle }, token);
      }
      return v.do === "cancel" ? billingApi.cancel(token) : billingApi.resume(token);
    },
    onSuccess: (_res, v) => {
      showToast.success(
        v.do === "switch" ? "Your plan is switched."
          : v.do === "cancel" ? "Your plan is cancelled. You won't be charged again."
          : "Your plan stays on.");
    },
    onError: (e) => showToast.error(
      apiErrorDetail(e) || "We couldn't confirm the change. Try again in a minute."),
    // After a failure too: a timeout may have gone through on Stripe's side.
    onSettled: () => qc.invalidateQueries({ queryKey: ["billing", "summary"] }),
  });
}

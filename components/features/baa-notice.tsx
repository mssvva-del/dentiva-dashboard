"use client";

import Link from "next/link";
import { useCan } from "@/lib/hooks/use-me";
import { useBaa } from "@/lib/hooks/use-onboarding";
import { PERM } from "@/lib/schemas/me";

/** Contact lists are refused until the clinic has signed; this is the way to sign. */
export function BaaNotice() {
  const { allowed } = useCan(PERM.MANAGE_SETTINGS);
  const { data } = useBaa(allowed);
  if (!allowed || !data || data.accepted) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <span>
        <span className="font-semibold">Sign the Terms &amp; BAA to add patients here.</span>{" "}
        HIPAA requires it before we handle a patient list for you.
      </span>
      <Link
        href="/onboarding?terms=1"
        className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
      >
        Review and sign
      </Link>
    </div>
  );
}

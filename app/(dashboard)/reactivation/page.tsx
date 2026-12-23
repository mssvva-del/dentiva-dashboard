import { RequirePermission } from "@/components/auth/can";
import { PERM } from "@/lib/schemas/me";
import { PageHeader } from "@/components/layout/page-header";
import { ReactivationList } from "@/components/features/reactivation-list";
import { ReactivationRoi } from "@/components/features/reactivation-roi";
import { CampaignsPanel } from "@/components/features/campaigns-panel";
import { ReactivationSources } from "@/components/features/reactivation-sources";
import { BaaNotice } from "@/components/features/baa-notice";
import { FaqBlock } from "@/components/features/faq-block";
import { FAQ_REACTIVATION } from "@/lib/faq-content";

export default function ReactivationPage() {
  return (
    <RequirePermission permission={PERM.VIEW_PATIENTS}>
      <div>
        <PageHeader
          breadcrumb="Dashboard / Reactivation"
          title="Reactivation"
          subtitle="Lapsed patients your AI can call back to re-book."
        />
        <BaaNotice />
        <ReactivationSources />
        <ReactivationRoi />
        <CampaignsPanel />
        <ReactivationList />
        <FaqBlock items={FAQ_REACTIVATION} title="How reactivation works" />
      </div>
    </RequirePermission>
  );
}

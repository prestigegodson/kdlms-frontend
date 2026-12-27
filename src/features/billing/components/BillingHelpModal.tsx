import { useState } from "react";
import { Accordion } from "@/components/ui/Accordion";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Modal } from "@/components/ui/Modal";
import { billingAccess, billingTopics } from "@/features/billing/billingTopics";
import { useAuthStore } from "@/stores/authStore";
import { useFeatureStore } from "@/stores/featureStore";

/** The Fees & Bills "Help" menu: pick a topic to open the guide at that topic. */
export function BillingHelpMenu() {
  const role = useAuthStore((state) => state.user?.role);
  const entitled = useFeatureStore((state) => state.billing);
  const [openTopicId, setOpenTopicId] = useState<string | null>(null);

  const guide = billingTopics(billingAccess(role, entitled));

  return (
    <>
      <ActionMenu
        label="Help"
        ariaLabel="Help: how Fees & Bills works"
        items={guide.map((topic) => ({
          label: topic.title,
          onSelect: () => setOpenTopicId(topic.id),
        }))}
      />
      <Modal
        open={openTopicId !== null}
        onClose={() => setOpenTopicId(null)}
        title="How Fees & Bills works"
        size="xl"
      >
        {/* Keyed so the topic picked from the menu is the one that starts open. */}
        <div key={openTopicId} className="space-y-3 text-sm text-slate-700 [&_p]:leading-relaxed">
          {guide.map((topic) => (
            <Accordion
              key={topic.id}
              title={topic.title}
              collapsible="always"
              defaultOpen={topic.id === openTopicId}
            >
              <div className="space-y-3">{topic.body}</div>
            </Accordion>
          ))}
        </div>
      </Modal>
    </>
  );
}

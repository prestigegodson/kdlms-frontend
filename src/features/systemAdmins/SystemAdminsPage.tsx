import { useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Tabs } from "@/components/ui/Tabs";
import { AdminsTab } from "@/features/systemAdmins/AdminsTab";
import { RolesTab } from "@/features/systemAdmins/RolesTab";

type Tab = "admins" | "roles";

/** The people who run KDLMS itself, and the roles that decide what each of them may do. */
export function SystemAdminsPage() {
  const [tab, setTab] = useState<Tab>("admins");
  return (
    <div className="space-y-6">
      <PageHeader
        title="System Admins"
        description="Who can manage KDLMS, and what each of them can do."
      />
      <Tabs<Tab>
        ariaLabel="System admins"
        value={tab}
        onChange={setTab}
        items={[
          { value: "admins", label: "Admins" },
          { value: "roles", label: "Roles" },
        ]}
      />
      {tab === "admins" ? <AdminsTab /> : <RolesTab />}
    </div>
  );
}

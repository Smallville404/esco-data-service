import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Navigate, useSearchParams } from "react-router-dom";
import {
  Shield,
  CreditCard,
  BellRing,
  Radio,
  Headphones,
  Zap,
  Settings,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AccessSettings } from "@/components/super-admin-settings/AccessSettings";
import { PaymentsSettingsPanel } from "@/components/super-admin-settings/PaymentsSettingsPanel";
import { UserUpdateSettings } from "@/components/super-admin-settings/UserUpdateSettings";
import { LiveAnnouncementSettings } from "@/components/super-admin-settings/LiveAnnouncementSettings";
import { SupportBrandingSettings } from "@/components/super-admin-settings/SupportBrandingSettings";
import { OperationsGuide } from "@/components/super-admin-settings/OperationsGuide";

type SettingsSection =
  | "access"
  | "payments"
  | "communications"
  | "live-announcement"
  | "support"
  | "operations";

const NAV: { id: SettingsSection; label: string; icon: typeof Shield }[] = [
  { id: "access", label: "Access", icon: Shield },
  { id: "payments", label: "Payments", icon: CreditCard },
  { id: "communications", label: "Update users", icon: BellRing },
  { id: "live-announcement", label: "Live announcement", icon: Radio },
  { id: "support", label: "Support", icon: Headphones },
  { id: "operations", label: "More tools", icon: Zap },
];

const SECTIONS: SettingsSection[] = [
  "access",
  "payments",
  "communications",
  "live-announcement",
  "support",
  "operations",
];

function parseSection(value: string | null): SettingsSection {
  if (value && SECTIONS.includes(value as SettingsSection)) {
    return value as SettingsSection;
  }
  return "payments";
}

export default function SuperAdminSettings() {
  const { profile } = useAuth();
  const [searchParams] = useSearchParams();
  const [section, setSection] = useState<SettingsSection>(() =>
    parseSection(searchParams.get("section"))
  );

  if (profile?.role !== "super_admin") {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="orders-sneat-page wallet-topups-page platform-settings-page pb-20 md:pb-8">
      <div className="platform-settings-intro">
        <div className="platform-settings-intro-accent" aria-hidden />
        <div className="platform-settings-intro-inner">
          <div className="platform-settings-badge">
            <Settings className="h-3.5 w-3.5" />
            Platform Settings
          </div>
          <p className="platform-settings-intro-desc">
            Only options that actively control the live app. Pricing, feature gates, and maintenance
            are managed in their dedicated admin pages.
          </p>
        </div>
      </div>

      <div className="sneat-line-tabs platform-settings-tabs" role="tablist" aria-label="Settings sections">
        {NAV.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={section === item.id}
              className={cn("sneat-line-tab", section === item.id && "is-active")}
              onClick={() => setSection(item.id)}
            >
              <Icon />
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="mt-4 space-y-4">
        {section === "access" && <AccessSettings />}
        {section === "payments" && <PaymentsSettingsPanel />}
        {section === "communications" && <UserUpdateSettings />}
        {section === "live-announcement" && <LiveAnnouncementSettings />}
        {section === "support" && <SupportBrandingSettings />}
        {section === "operations" && <OperationsGuide />}
      </div>
    </div>
  );
}

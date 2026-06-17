import { Zap } from "lucide-react";
import { PlatformSettingsSection, SettingsRelatedLinks } from "./PlatformSettingsShell";

const OPERATIONS_LINKS = [
  {
    title: "Operation Gates",
    description: "Turn off data orders, storefront, wallet top-up, API, or full maintenance mode.",
    href: "/operation-gates",
  },
  {
    title: "Price Setting",
    description: "Network packages, agent pricing tiers, and storefront product pricing.",
    href: "/pricing-console",
  },
  {
    title: "Global Pricing",
    description: "Base costs and margins for data bundles across networks.",
    href: "/global-pricing",
  },
  {
    title: "Registration Codes",
    description: "Discount and promo rules for purchases.",
    href: "/promotion-codes",
  },
  {
    title: "External API Management",
    description: "API keys, quotas, and vendor integrations.",
    href: "/external-api-management",
  },
];

export function OperationsGuide() {
  return (
    <PlatformSettingsSection
      icon={Zap}
      title="Feature & operations control"
      description="Use dedicated tools for toggling features, pricing, and downtime — those controls are not duplicated here."
    >
      <SettingsRelatedLinks links={OPERATIONS_LINKS} />
      <p className="sneat-settings-note">
        Removed from this page: unused toggles (AI, SMS, security timeouts, API defaults) that were not connected to the app.
        Maintenance mode lives only under Operation Gates to avoid conflicting switches.
      </p>
    </PlatformSettingsSection>
  );
}

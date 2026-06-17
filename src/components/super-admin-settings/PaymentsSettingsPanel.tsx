import { Percent, Wallet } from "lucide-react";
import { usePlatformSettings } from "@/hooks/usePlatformSettings";
import { PaymentGatewaySettings } from "./PaymentGatewaySettings";
import { MomoSettings } from "./MomoSettings";
import { SettingInput } from "./SettingInput";
import { PlatformSettingsSection } from "./PlatformSettingsShell";

export function PaymentsSettingsPanel() {
  const { getNumberSetting, updateSetting, isLoading, isUpdating } = usePlatformSettings();

  return (
    <div className="space-y-4">
      <PaymentGatewaySettings />
      <MomoSettings />
      <PlatformSettingsSection
        icon={Wallet}
        title="Wallet top-up"
        description="Limits shown on the merchant wallet top-up flow."
      >
        <SettingInput
          id="minimum_topup_amount"
          label="Minimum top-up amount"
          description="Enforced when agents add funds to their wallet (Deposits page)."
          value={getNumberSetting("minimum_topup_amount") || 50}
          onSave={(value) => updateSetting({ key: "minimum_topup_amount", value: Number(value) })}
          type="number"
          suffix="GHS"
          loading={isLoading}
          disabled={isUpdating}
        />
      </PlatformSettingsSection>
      <PlatformSettingsSection
        icon={Percent}
        title="Commission withdrawals"
        description="Minimum amount merchants must reach before they can withdraw commission to MoMo."
      >
        <SettingInput
          id="minimum_commission_payout"
          label="Minimum payout amount"
          description="Shown on Commission → Withdraw and enforced when agents request MoMo payouts."
          value={getNumberSetting("minimum_commission_payout") || 20}
          onSave={(value) =>
            updateSetting({
              key: "minimum_commission_payout",
              value: Number(value),
              description: "Minimum GHS amount agents/admins can withdraw from commission balance",
            })
          }
          type="number"
          suffix="GHS"
          loading={isLoading}
          disabled={isUpdating}
        />
      </PlatformSettingsSection>
    </div>
  );
}

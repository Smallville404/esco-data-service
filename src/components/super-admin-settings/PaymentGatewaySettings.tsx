import { CreditCard } from "lucide-react";
import { usePlatformSettings } from "@/hooks/usePlatformSettings";
import { SettingSelect } from "./SettingSelect";
import { SettingInput } from "./SettingInput";
import { PlatformSettingsSection } from "./PlatformSettingsShell";

const PAYMENT_GATEWAY_OPTIONS = [
  { value: "moolre", label: "Moolre (Mobile Money)" },
  { value: "paystack", label: "Paystack (Card / MoMo)" },
];

export function PaymentGatewaySettings() {
  const { getStringSetting, getNumberSetting, updateSetting, isLoading, isUpdating } = usePlatformSettings();

  const currentGateway = getStringSetting("storefront_payment_gateway") || "moolre";
  const paystackFee = getNumberSetting("paystack_fee_percentage") || 1.95;

  return (
    <PlatformSettingsSection
      icon={CreditCard}
      title="Storefront payments"
      description="Gateway used for public storefront checkout and related payment flows."
    >
      <SettingSelect
        id="storefront_payment_gateway"
        label="Payment gateway"
        description="Applies to storefront purchases and wallet top-ups that use the shared payment stack."
        value={currentGateway}
        onValueChange={(value) => updateSetting({ key: "storefront_payment_gateway", value })}
        options={PAYMENT_GATEWAY_OPTIONS}
        disabled={isUpdating}
        loading={isLoading}
        placeholder="Select gateway"
      />
      {currentGateway === "paystack" && (
        <SettingInput
          id="paystack_fee_percentage"
          label="Paystack fee passed to customer"
          description="Percentage added on top of the order total (e.g. 1.95)."
          value={paystackFee}
          onSave={(value) => updateSetting({ key: "paystack_fee_percentage", value: Number(value) })}
          type="number"
          suffix="%"
          loading={isLoading}
          disabled={isUpdating}
        />
      )}
    </PlatformSettingsSection>
  );
}

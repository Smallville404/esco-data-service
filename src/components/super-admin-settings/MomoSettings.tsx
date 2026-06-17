import { useState, useEffect } from "react";
import { Smartphone, Save, Loader2 } from "lucide-react";
import { usePlatformSettings } from "@/hooks/usePlatformSettings";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PlatformSettingsSection } from "./PlatformSettingsShell";

interface MomoDetails {
  name?: string;
  number?: string;
}

export function MomoSettings() {
  const { getSetting, updateSetting, isLoading, isUpdating } = usePlatformSettings();
  const [momoName, setMomoName] = useState("");
  const [momoNumber, setMomoNumber] = useState("");
  const [hasChanges, setHasChanges] = useState(false);

  const momoData = getSetting("manual_topup_momo") as MomoDetails | null;

  useEffect(() => {
    if (momoData) {
      setMomoName(momoData.name || "");
      setMomoNumber(momoData.number || "");
    }
  }, [momoData]);

  useEffect(() => {
    const changed = momoName !== (momoData?.name || "") || momoNumber !== (momoData?.number || "");
    setHasChanges(changed);
  }, [momoName, momoNumber, momoData]);

  const handleSave = () => {
    updateSetting({
      key: "manual_topup_momo",
      value: { name: momoName, number: momoNumber },
    });
  };

  return (
    <PlatformSettingsSection
      icon={Smartphone}
      title="Manual MoMo top-up"
      description="Account details agents see when paying via manual Mobile Money transfer."
    >
      <div className="sneat-settings-field-grid">
        <div className="space-y-1.5">
          <Label htmlFor="momo_name">Account name</Label>
          <Input
            id="momo_name"
            className="sneat-settings-input"
            value={momoName}
            onChange={(e) => setMomoName(e.target.value)}
            placeholder="Account holder name"
            disabled={isUpdating || isLoading}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="momo_number">MoMo number</Label>
          <Input
            id="momo_number"
            className="sneat-settings-input"
            value={momoNumber}
            onChange={(e) => setMomoNumber(e.target.value)}
            placeholder="0554303269"
            disabled={isUpdating || isLoading}
          />
        </div>
      </div>
      {hasChanges && (
        <Button onClick={handleSave} disabled={isUpdating} className="sneat-settings-save-btn">
          {isUpdating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Saving…
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              Save MoMo details
            </>
          )}
        </Button>
      )}
    </PlatformSettingsSection>
  );
}

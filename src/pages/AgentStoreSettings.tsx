import { useState, useEffect, useMemo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { getStorefrontUrl, getStorefrontUrlDisplayPrefix } from "@/lib/storefrontUrl";
import {
  isValidGhanaPhone,
  normalizeWhatsAppCommunityLink,
  toWhatsAppWaMeDigits,
} from "@/lib/phoneNumber";
import {
  Store,
  Settings,
  Palette,
  DollarSign,
  Copy,
  ExternalLink,
  Loader2,
  Save,
  MessageCircle,
  Check,
  AlertCircle,
  CheckCircle2,
  Link2,
  Power,
  Globe,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import StoreAppearanceSettings from "@/components/storefront/StoreAppearanceSettings";
import StoreProductPricing from "@/components/storefront/StoreProductPricing";

type StorefrontTab = "settings" | "appearance" | "pricing";

const STOREFRONT_TABS: { id: StorefrontTab; label: string; icon: typeof Settings }[] = [
  { id: "settings", label: "Settings", icon: Settings },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "pricing", label: "Pricing", icon: DollarSign },
];

export default function AgentStoreSettings() {
  const { user, profile } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<StorefrontTab>("settings");
  const [storeUsername, setStoreUsername] = useState((profile as any)?.store_username || "");
  const [storeName, setStoreName] = useState((profile as any)?.store_name || "");
  const [supportWhatsapp, setSupportWhatsapp] = useState((profile as any)?.store_support_whatsapp || "");
  const [whatsappGroupLink, setWhatsappGroupLink] = useState((profile as any)?.whatsapp_community_link || "");
  const [storeActive, setStoreActive] = useState((profile as any)?.store_is_active ?? true);
  const [copied, setCopied] = useState(false);
  const [isCheckingUsername, setIsCheckingUsername] = useState(false);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    if (profile) {
      setStoreUsername((profile as any).store_username || "");
      setStoreName((profile as any).store_name || "");
      setSupportWhatsapp((profile as any).store_support_whatsapp || "");
      setWhatsappGroupLink((profile as any).whatsapp_community_link || "");
      setStoreActive((profile as any).store_is_active ?? true);
    }
  }, [profile]);

  useEffect(() => {
    const normalizedUsername = storeUsername.toLowerCase().replace(/[^a-z0-9-]/g, "");

    if (normalizedUsername === (profile as any)?.store_username) {
      setUsernameAvailable(true);
      return;
    }

    if (normalizedUsername.length < 3) {
      setUsernameAvailable(null);
      return;
    }

    setIsCheckingUsername(true);
    setUsernameAvailable(null);

    const checkUsername = async () => {
      const { data, error } = await supabase.rpc("check_store_username_available", {
        p_username: normalizedUsername,
        p_user_id: user?.id || "",
      });

      if (error) {
        console.error("Error checking username:", error);
        setUsernameAvailable(null);
      } else {
        setUsernameAvailable(data === true);
      }
      setIsCheckingUsername(false);
    };

    const timeoutId = setTimeout(checkUsername, 500);
    return () => clearTimeout(timeoutId);
  }, [storeUsername, profile, user?.id]);

  const updateSettingsMutation = useMutation({
    mutationFn: async () => {
      const normalizedUsername = storeUsername.toLowerCase().replace(/[^a-z0-9-]/g, "");

      if (normalizedUsername !== (profile as any)?.store_username) {
        const { data: isAvailable, error: checkError } = await supabase.rpc(
          "check_store_username_available",
          {
            p_username: normalizedUsername,
            p_user_id: user?.id || "",
          },
        );

        if (checkError || !isAvailable) {
          throw new Error("This store username is already taken");
        }
      }

      const trimmedWhatsapp = supportWhatsapp.trim();
      const trimmedCommunity = whatsappGroupLink.trim();
      let normalizedWhatsapp: string | null = null;
      let normalizedCommunity: string | null = null;

      if (trimmedWhatsapp) {
        if (!isValidGhanaPhone(trimmedWhatsapp)) {
          throw new Error("Enter a valid Ghana WhatsApp number (e.g. 0241234567 or 233241234567).");
        }
        normalizedWhatsapp = toWhatsAppWaMeDigits(trimmedWhatsapp);
      }

      if (trimmedCommunity) {
        normalizedCommunity = normalizeWhatsAppCommunityLink(trimmedCommunity);
        if (!normalizedCommunity) {
          throw new Error("Enter a valid WhatsApp group link (e.g. https://chat.whatsapp.com/…).");
        }
      }

      const { error } = await supabase
        .from("profiles")
        .update({
          store_username: normalizedUsername,
          store_name: storeName,
          store_support_whatsapp: normalizedWhatsapp,
          whatsapp_community_link: normalizedCommunity,
          store_is_active: storeActive,
        })
        .eq("id", user?.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Store settings updated" });
      queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (error: any) => {
      toast({
        title: "Error updating settings",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const memoizedStoreData = useMemo(
    () => ({
      store_logo_url: (profile as any)?.store_logo_url,
      store_primary_color: (profile as any)?.store_primary_color,
      store_accent_color: (profile as any)?.store_accent_color,
      store_description: (profile as any)?.store_description,
      store_name: (profile as any)?.store_name,
      store_theme_preset: (profile as any)?.store_theme_preset,
    }),
    [
      (profile as any)?.store_logo_url,
      (profile as any)?.store_primary_color,
      (profile as any)?.store_accent_color,
      (profile as any)?.store_description,
      (profile as any)?.store_name,
      (profile as any)?.store_theme_preset,
    ],
  );

  const savedUsername = (profile as any)?.store_username as string | undefined;
  const storeUrl = savedUsername ? getStorefrontUrl(savedUsername) : null;

  const copyStoreLink = () => {
    if (storeUrl) {
      navigator.clipboard.writeText(storeUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast({ title: "Store link copied!" });
    }
  };

  const usernameState =
    storeUsername.length >= 3
      ? usernameAvailable === true
        ? "valid"
        : usernameAvailable === false
          ? "invalid"
          : null
      : null;

  const usernameGroupClass = cn(
    "sneat-storefront-username-group",
    usernameState === "valid" && "sneat-storefront-username-group--valid",
    usernameState === "invalid" && "sneat-storefront-username-group--invalid",
  );

  return (
    <div className="sneat-storefront-page animate-fade-in">
      <section className="storefront-settings-hero">
        <div className="storefront-settings-hero__backdrop" aria-hidden="true">
          <div className="storefront-settings-hero__gradient" />
          <span className="storefront-settings-hero__glow storefront-settings-hero__glow--a" />
          <span className="storefront-settings-hero__glow storefront-settings-hero__glow--b" />
        </div>
        <div className="storefront-settings-hero__content">
          <div className="storefront-settings-hero__main">
            <div className="storefront-settings-hero__badge">
              <Sparkles className="h-3.5 w-3.5" />
              Public storefront
            </div>
            <h1>My Storefront</h1>
            <p>Configure your customer-facing store on dataking.store</p>
            <div className="storefront-settings-hero__actions">
              <span
                className={cn(
                  "sneat-storefront-status",
                  storeActive ? "sneat-storefront-status--live" : "sneat-storefront-status--off",
                )}
              >
                <Power className="h-3.5 w-3.5" aria-hidden />
                {storeActive ? "Store live" : "Store hidden"}
              </span>
              {storeUrl && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="storefront-settings-hero__preview-btn"
                  asChild
                >
                  <a href={storeUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-3.5 w-3.5" />
                    Preview store
                  </a>
                </Button>
              )}
            </div>
          </div>
          {storeUrl && (
            <div className="storefront-settings-hero__link">
              <Globe className="h-4 w-4 shrink-0 text-[#fdba74]" />
              <code className="truncate">{storeUrl}</code>
              <button type="button" onClick={copyStoreLink} className="storefront-settings-hero__copy">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
          )}
        </div>
      </section>

      <div className="storefront-settings-stats">
        <div className="storefront-settings-stat">
          <span className="storefront-settings-stat__label">Store name</span>
          <strong>{storeName?.trim() || "Not set"}</strong>
        </div>
        <div className="storefront-settings-stat">
          <span className="storefront-settings-stat__label">Username</span>
          <strong>{savedUsername ? `@${savedUsername}` : "Not set"}</strong>
        </div>
        <div className="storefront-settings-stat">
          <span className="storefront-settings-stat__label">Visibility</span>
          <strong className={storeActive ? "text-[#56ca00]" : "text-[#e69a00]"}>
            {storeActive ? "Public" : "Hidden"}
          </strong>
        </div>
      </div>

      <div className="storefront-settings-panel">
        <div className="sneat-line-tabs storefront-settings-tabs" role="tablist" aria-label="Storefront sections">
          {STOREFRONT_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={cn("sneat-line-tab", isActive && "is-active")}
                onClick={() => setActiveTab(tab.id)}
              >
                <Icon />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="storefront-settings-panel__body">
          {activeTab === "settings" && (
            <div className="sneat-storefront-grid">
              <section className="sneat-storefront-card storefront-settings-card">
                <div className="sneat-storefront-card-head">
                  <span className="sneat-storefront-card-icon" aria-hidden>
                    <Store className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h5>Store configuration</h5>
                    <p>Set up your store details and preferences</p>
                  </div>
                </div>
                <div className="sneat-storefront-card-body">
                  <div className="sneat-storefront-field space-y-2">
                    <Label htmlFor="store-username">Store username</Label>
                    <div className={usernameGroupClass}>
                      <span className="sneat-storefront-username-prefix">
                        {getStorefrontUrlDisplayPrefix()}
                      </span>
                      <Input
                        id="store-username"
                        placeholder="my-store"
                        value={storeUsername}
                        onChange={(e) =>
                          setStoreUsername(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))
                        }
                        className="pr-10"
                      />
                      {storeUsername.length >= 3 && (
                        <span className="flex w-10 shrink-0 items-center justify-center">
                          {isCheckingUsername ? (
                            <Loader2 className="h-4 w-4 animate-spin text-[#a1acb8]" />
                          ) : usernameAvailable === true ? (
                            <CheckCircle2 className="h-4 w-4 text-[#71dd37]" />
                          ) : usernameAvailable === false ? (
                            <AlertCircle className="h-4 w-4 text-[#ff3e1d]" />
                          ) : null}
                        </span>
                      )}
                    </div>
                    <div className="sneat-settings-field-hint flex-wrap">
                      <p className="sneat-settings-field-note">
                        Only lowercase letters, numbers, and hyphens allowed
                      </p>
                      {storeUsername.length >= 3 && usernameAvailable === false && (
                        <p className="text-xs font-medium text-[#ff3e1d]">Username taken</p>
                      )}
                      {storeUsername.length >= 3 &&
                        usernameAvailable === true &&
                        storeUsername !== (profile as any)?.store_username && (
                          <p className="text-xs font-medium text-[#71dd37]">Available</p>
                        )}
                    </div>
                  </div>

                  <div className="sneat-storefront-field space-y-2">
                    <Label htmlFor="store-name">Store name</Label>
                    <Input
                      id="store-name"
                      placeholder="My Data Store"
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      className="sneat-storefront-input"
                    />
                  </div>

                  <div className="sneat-storefront-field space-y-2">
                    <Label htmlFor="support-whatsapp">Support WhatsApp number</Label>
                    <div className="relative">
                      <MessageCircle className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a1acb8]" />
                      <Input
                        id="support-whatsapp"
                        placeholder="0241234567 or 233241234567"
                        value={supportWhatsapp}
                        onChange={(e) => setSupportWhatsapp(e.target.value)}
                        className="sneat-storefront-input pl-10"
                      />
                    </div>
                  </div>

                  <div className="sneat-storefront-field space-y-2">
                    <Label htmlFor="whatsapp-group">WhatsApp group / community link</Label>
                    <div className="relative">
                      <MessageCircle className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a1acb8]" />
                      <Input
                        id="whatsapp-group"
                        placeholder="https://chat.whatsapp.com/..."
                        value={whatsappGroupLink}
                        onChange={(e) => setWhatsappGroupLink(e.target.value)}
                        className="sneat-storefront-input pl-10"
                      />
                    </div>
                    <p className="sneat-settings-field-note">
                      Shown to customers on your storefront so they can join your community.
                    </p>
                  </div>

                  <div className="sneat-storefront-toggle-row">
                    <div className="min-w-0">
                      <Label className="text-[#566a7f]">Store active</Label>
                      <p className="sneat-settings-field-note mt-0.5">
                        Enable to make your store visible to customers
                      </p>
                    </div>
                    <Switch
                      checked={storeActive}
                      onCheckedChange={setStoreActive}
                      className="storefront-settings-switch"
                    />
                  </div>

                  <Button
                    className="sneat-storefront-btn-primary"
                    onClick={() => updateSettingsMutation.mutate()}
                    disabled={
                      updateSettingsMutation.isPending ||
                      isCheckingUsername ||
                      (storeUsername.length >= 3 && usernameAvailable === false)
                    }
                  >
                    {updateSettingsMutation.isPending ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="mr-2 h-4 w-4" />
                    )}
                    Save settings
                  </Button>
                </div>
              </section>

              <section className="sneat-storefront-card storefront-settings-card">
                <div className="sneat-storefront-card-head">
                  <span className="sneat-storefront-card-icon" aria-hidden>
                    <Link2 className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h5>Share your store</h5>
                    <p>Send this link to customers on WhatsApp, social media, or QR codes</p>
                  </div>
                </div>
                <div className="sneat-storefront-card-body">
                  {storeUrl ? (
                    <>
                      <div className="sneat-storefront-link-box storefront-settings-link-box">
                        <code>{storeUrl}</code>
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Button
                          variant="outline"
                          className="sneat-storefront-btn-outline"
                          onClick={copyStoreLink}
                        >
                          {copied ? (
                            <Check className="mr-2 h-4 w-4" />
                          ) : (
                            <Copy className="mr-2 h-4 w-4" />
                          )}
                          {copied ? "Copied!" : "Copy link"}
                        </Button>
                        <Button variant="outline" className="sneat-storefront-btn-outline" asChild>
                          <a href={storeUrl} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="mr-2 h-4 w-4" />
                            Open store
                          </a>
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="storefront-settings-empty-link">
                      <Link2 className="h-8 w-8 text-[#d9dee3]" />
                      <p>Set a store username above to generate your public link</p>
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {activeTab === "appearance" && (
            <StoreAppearanceSettings storeData={memoizedStoreData} />
          )}

          {activeTab === "pricing" && <StoreProductPricing />}
        </div>
      </div>
    </div>
  );
}

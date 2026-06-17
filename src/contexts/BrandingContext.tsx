import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./AuthContext";
import logoImage from "@/assets/logo.png";
import { APP_NAME, APP_DESCRIPTION } from "@/lib/branding";
import { usePlatformDefaults } from "@/contexts/PlatformDefaultsContext";

const DEFAULT_TITLE = APP_NAME;
const DEFAULT_DESCRIPTION = APP_DESCRIPTION;
import { OG_IMAGE_URL } from "@/lib/branding";

const DEFAULT_IMAGE = OG_IMAGE_URL;
const DEFAULT_FAVICON = logoImage;

interface BrandingInfo {
  businessName: string | null;
  businessLogo: string | null;
  businessSlug: string | null;
  businessFavicon: string | null;
  supportWhatsapp: string | null;
  adminId: string | null;
  isLoaded: boolean;
}

interface BrandingContextType {
  branding: BrandingInfo;
  isWhiteLabeled: boolean;
  isBrandingLoading: boolean;
  refreshBranding: () => Promise<void>;
  setRegistrationBranding: (branding: Partial<BrandingInfo>) => void;
}

const defaultBranding: BrandingInfo = {
  businessName: null,
  businessLogo: null,
  businessSlug: null,
  businessFavicon: null,
  supportWhatsapp: null,
  adminId: null,
  isLoaded: false,
};

const BrandingContext = createContext<BrandingContextType | undefined>(undefined);

export function BrandingProvider({ children }: { children: React.ReactNode }) {
  const { profile, role, isLoading: isAuthLoading } = useAuth();
  const { platformName: configuredPlatformName } = usePlatformDefaults();
  
  const [branding, setBranding] = useState<BrandingInfo>(defaultBranding);
  const [isBrandingLoading, setIsBrandingLoading] = useState(false);
  const [registrationBranding, setRegistrationBrandingState] = useState<Partial<BrandingInfo> | null>(null);

  const fetchAdminBranding = useCallback(async (adminId: string) => {
    setIsBrandingLoading(true);
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("business_name, business_logo_url, business_slug, store_support_whatsapp, business_favicon_url")
        .eq("id", adminId)
        .single();

      if (!error && data) {
        setBranding({
          businessName: data.business_name,
          businessLogo: data.business_logo_url,
          businessFavicon: data.business_favicon_url,
          businessSlug: data.business_slug,
          supportWhatsapp: data.store_support_whatsapp,
          adminId,
          isLoaded: true,
        });
      } else {
        setBranding({ ...defaultBranding, isLoaded: true });
      }
    } finally {
      setIsBrandingLoading(false);
    }
  }, []);

  const refreshBranding = useCallback(async () => {
    if (role === "agent" && profile?.parent_id) {
      await fetchAdminBranding(profile.parent_id);
    } else {
      setBranding({ ...defaultBranding, isLoaded: true });
    }
  }, [role, profile?.parent_id, fetchAdminBranding]);

  const setRegistrationBranding = useCallback((brandingData: Partial<BrandingInfo>) => {
    setRegistrationBrandingState(brandingData);
    setBranding({
      ...defaultBranding,
      ...brandingData,
      isLoaded: true,
    });
  }, []);

  // Fetch branding when agent's parent_id is available
  useEffect(() => {
    // Wait for auth to finish loading before making any decisions
    if (isAuthLoading) {
      return;
    }

    // If registration branding is set (for agent registration flow), use it
    if (registrationBranding) {
      return;
    }

    // For logged-in agents, fetch their admin's branding directly from DB
    if (role === "agent" && profile?.parent_id) {
      fetchAdminBranding(profile.parent_id);
    } else if (profile && role) {
      // Admins and Super Admins see platform branding (no white-label)
      setBranding({ ...defaultBranding, isLoaded: true });
    }
  }, [isAuthLoading, profile?.parent_id, role, registrationBranding, fetchAdminBranding]);

  // Agents see white-label branding if their admin has set it up
  const isWhiteLabeled = Boolean(
    branding.isLoaded && 
    (branding.businessName || branding.businessLogo) &&
    (role === "agent" || registrationBranding)
  );

  useEffect(() => {
    if (typeof document === "undefined") return;

    const platformTitle = configuredPlatformName || DEFAULT_TITLE;
    const brandName = isWhiteLabeled && branding.businessName ? branding.businessName : null;
    const brandTitle = brandName ? `${brandName} | ${platformTitle}` : platformTitle;
    document.title = brandTitle;

    const description = brandName
      ? `${brandName} dashboard for agents and partners`
      : DEFAULT_DESCRIPTION;

    const brandImage = branding.businessLogo || branding.businessFavicon || DEFAULT_IMAGE;
    const favicon = branding.businessFavicon || branding.businessLogo || DEFAULT_FAVICON;

    const updateMeta = (selector: string, attr: string, value: string) => {
      const element = document.querySelector(selector) as HTMLMetaElement | null;
      if (element) {
        element.setAttribute(attr, value);
        return;
      }
      const newMeta = document.createElement("meta");
      if (selector.includes("[property")) {
        const property = selector.match(/property="([^"]+)"/)?.[1];
        if (property) newMeta.setAttribute("property", property);
      } else if (selector.includes("[name")) {
        const name = selector.match(/name="([^"]+)"/)?.[1];
        if (name) newMeta.setAttribute("name", name);
      }
      newMeta.setAttribute(attr, value);
      document.head.appendChild(newMeta);
    };

    const updateIcon = (href: string) => {
      let iconLink = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
      if (!iconLink) {
        iconLink = document.createElement("link");
        iconLink.setAttribute("rel", "icon");
        document.head.appendChild(iconLink);
      }
      iconLink.href = href;
    };

    updateMeta("meta[name='description']", "content", description);
    updateMeta("meta[property='og:title']", "content", brandName ?? platformTitle);
    updateMeta("meta[property='og:description']", "content", description);
    updateMeta("meta[name='twitter:title']", "content", brandName ?? platformTitle);
    updateMeta("meta[name='twitter:description']", "content", description);
    updateMeta("meta[property='og:image']", "content", brandImage);
    updateMeta("meta[name='twitter:image']", "content", brandImage);

    updateIcon(favicon);
  }, [branding, isWhiteLabeled, configuredPlatformName]);

  return (
    <BrandingContext.Provider value={{ branding, isWhiteLabeled, isBrandingLoading, refreshBranding, setRegistrationBranding }}>
      {children}
    </BrandingContext.Provider>
  );
}

export function useBranding() {
  const context = useContext(BrandingContext);
  if (context === undefined) {
    throw new Error("useBranding must be used within a BrandingProvider");
  }
  return context;
}

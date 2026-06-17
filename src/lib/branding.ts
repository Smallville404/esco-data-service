/** Platform branding (sidebar, preloader, auth, document title) */
export const APP_NAME = "Esco Data Service";
export const APP_BRAND_NAME = "Esco Data";
export const APP_BRAND_TAGLINE = "Service";
export const APP_TAGLINE = "Esco Data Service";
export const APP_DESCRIPTION = "Professional data reselling platform for merchants and partners";

/** Primary brand color (auth buttons, links, accents) */
export const APP_BRAND_PRIMARY = "#f97316";
export const APP_BRAND_PRIMARY_HOVER = "#ea580c";

/** Auth page design credit */
export const DESIGN_CREDIT_NAME = "Rexa Digitals";
export const DESIGN_CREDIT_EMAIL = "smallvillestudios10@gmail.com";
/** Production site URL — used for OG tags, storefront share links, etc. */
export const SITE_URL = (
  import.meta.env.VITE_SITE_URL as string | undefined
)?.replace(/\/$/, "") || "https://escodataservice.com";

export const OG_IMAGE_URL = `${SITE_URL}/og-image.jpg`;

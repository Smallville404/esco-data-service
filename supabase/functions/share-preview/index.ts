import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const BOT_USER_AGENTS = [
  "facebookexternalhit",
  "Facebot",
  "Twitterbot",
  "WhatsApp",
  "TelegramBot",
  "LinkedInBot",
  "Pinterest",
  "Slackbot",
  "Discordbot",
  "applebot",
  "googlebot",
  "bingbot",
];

const isBot = (userAgent: string): boolean => {
  const ua = userAgent.toLowerCase();
  return BOT_USER_AGENTS.some((bot) => ua.includes(bot.toLowerCase()));
};

const escapeHtml = (text: string): string => {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
};

const generateHtmlPreview = (
  title: string,
  description: string,
  imageUrl: string | null,
  redirectUrl: string,
  pageUrl: string,
): string => {
  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);
  const siteUrl = Deno.env.get("SITE_URL") || "https://kingsuccessdata.com";
  const safeImage = imageUrl ? escapeHtml(imageUrl) : `${siteUrl}/og-image.jpg`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDescription}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${escapeHtml(title)}">
  <meta property="og:url" content="${escapeHtml(pageUrl)}">
  <meta property="og:title" content="${safeTitle}">
  <meta property="og:description" content="${safeDescription}">
  <meta property="og:image" content="${safeImage}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:url" content="${escapeHtml(pageUrl)}">
  <meta name="twitter:title" content="${safeTitle}">
  <meta name="twitter:description" content="${safeDescription}">
  <meta name="twitter:image" content="${safeImage}">
  <link rel="icon" type="image/png" href="${safeImage}">
  <meta http-equiv="refresh" content="0; url=${escapeHtml(redirectUrl)}">
  <script>window.location.href = "${escapeHtml(redirectUrl)}";</script>
</head>
<body>
  <p>Redirecting to <a href="${escapeHtml(redirectUrl)}">${safeTitle}</a>...</p>
</body>
</html>`;
};

function parseSharePath(url: URL): { type: string; identifier: string } | null {
  const pathParts = url.pathname.split("/").filter(Boolean);
  const shareIdx = pathParts.indexOf("share-preview");

  if (shareIdx >= 0 && pathParts.length >= shareIdx + 3) {
    return {
      type: pathParts[shareIdx + 1],
      identifier: decodeURIComponent(pathParts[shareIdx + 2]),
    };
  }

  const pathParam = url.searchParams.get("path");
  if (pathParam) {
    const parts = pathParam.split("/").filter(Boolean);
    if (parts.length >= 2) {
      return { type: parts[0], identifier: decodeURIComponent(parts[1]) };
    }
  }

  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    const parsed = parseSharePath(url);

    if (!parsed) {
      return new Response(JSON.stringify({ error: "Invalid path" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { type, identifier } = parsed;
    const userAgent = req.headers.get("user-agent") || "";
    const siteUrl = (Deno.env.get("SITE_URL") || "https://kingsuccessdata.com").replace(/\/$/, "");
    const storefrontUrl = (Deno.env.get("STOREFRONT_URL") || siteUrl).replace(/\/$/, "");
    const useDedicatedStorefront = storefrontUrl !== siteUrl;

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    let title = "Fab Data Hub";
    let description = "Professional data reselling platform for merchants and partners";
    let imageUrl: string | null = `${siteUrl}/og-image.jpg`;
    let redirectUrl = siteUrl;
    let pageUrl = `${siteUrl}/${type}/${identifier}`;

    if (type === "join" || type === "v") {
      const slug = identifier.toLowerCase();
      const { data: vendor } = await supabase.rpc("get_vendor_portal_info", { slug });

      const v = Array.isArray(vendor) ? vendor[0] : vendor;
      if (v) {
        title = v.business_name ? `Join ${v.business_name}` : `Join ${identifier}`;
        description = `Join ${v.business_name || identifier}'s team on Fab Data Hub`;
        imageUrl = v.business_logo_url || v.business_favicon_url || imageUrl;
        redirectUrl = `${siteUrl}/${type}/${slug}`;
        pageUrl = redirectUrl;
      }
    } else if (type === "s") {
      const username = identifier.toLowerCase();
      const { data: stores } = await supabase.rpc("get_public_storefront_profile", {
        p_username: username,
      });

      const s = Array.isArray(stores) ? stores[0] : stores;
      if (s) {
        title = s.store_name || s.business_name || username;
        description =
          (s.store_description && String(s.store_description).trim()) ||
          `Shop affordable data bundles at ${title}`;
        imageUrl = s.store_logo_url || imageUrl;
        redirectUrl = useDedicatedStorefront
          ? `${storefrontUrl}/${username}`
          : `${siteUrl}/s/${username}`;
        pageUrl = redirectUrl;
      }
    }

    const html = generateHtmlPreview(title, description, imageUrl, redirectUrl, pageUrl);

    return new Response(html, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": isBot(userAgent) ? "public, max-age=3600" : "no-cache",
      },
    });
  } catch (error) {
    console.error("Share preview error:", error);
    const siteUrl = Deno.env.get("SITE_URL") || "https://kingsuccessdata.com";
    return new Response(
      `<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0; url=${siteUrl}"></head><body>Redirecting...</body></html>`,
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "text/html" },
      },
    );
  }
});

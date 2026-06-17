import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT) || 3000;
const dist = path.join(__dirname, "dist");

const CRAWLER_UA =
  /facebookexternalhit|Facebot|WhatsApp|Twitterbot|TelegramBot|LinkedInBot|Slackbot|Discordbot|Pinterest|Googlebot|bingbot/i;

function sharePreviewBase() {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
  if (!supabaseUrl) return null;
  return `${supabaseUrl.replace(/\/$/, "")}/functions/v1/share-preview`;
}

function isCrawler(req) {
  return CRAWLER_UA.test(req.get("user-agent") || "");
}

function isDatakingHost(req) {
  return /^(www\.)?dataking\.store$/i.test(req.get("host") || "");
}

app.use(express.static(dist, { index: false }));

app.get("*", (req, res, next) => {
  const previewBase = sharePreviewBase();

  if (previewBase && isCrawler(req)) {
    const storefrontSlug = req.path.match(/^\/([a-zA-Z0-9_-]+)\/?$/);
    const legacySlug = req.path.match(/^\/s\/([a-zA-Z0-9_-]+)\/?$/);

    if (isDatakingHost(req) && storefrontSlug) {
      return res.redirect(302, `${previewBase}?path=s/${storefrontSlug[1]}`);
    }
    if (legacySlug) {
      return res.redirect(302, `${previewBase}/s/${legacySlug[1]}`);
    }
  }

  const indexPath = path.join(dist, "index.html");
  res.sendFile(indexPath, (err) => {
    if (err) next(err);
  });
});

app.listen(port, "0.0.0.0", () => {
  console.log(`King Success Data Hub listening on port ${port}`);
});

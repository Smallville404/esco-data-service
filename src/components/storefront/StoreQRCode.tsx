import { useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { getStorefrontUrl } from "@/lib/storefrontUrl";
import { Download, Copy, Share2, Printer, QrCode, Check } from "lucide-react";

export default function StoreQRCode() {
  const { profile } = useAuth();
  const qrRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  const storeUsername = (profile as any)?.store_username;
  const storeName = (profile as any)?.store_name || "My Store";
  const storeUrl = storeUsername ? getStorefrontUrl(storeUsername) : null;

  const primaryColor = (profile as any)?.store_primary_color || "#f97316";

  const handleDownload = () => {
    if (!qrRef.current) return;

    const svg = qrRef.current.querySelector("svg");
    if (!svg) return;

    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const img = new Image();

    img.onload = () => {
      canvas.width = 400;
      canvas.height = 400;
      ctx!.fillStyle = "white";
      ctx!.fillRect(0, 0, 400, 400);
      ctx!.drawImage(img, 0, 0, 400, 400);

      const link = document.createElement("a");
      link.download = `${storeUsername}-qr-code.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    };

    img.src = `data:image/svg+xml;base64,${btoa(svgData)}`;
    toast({ title: "QR Code downloaded" });
  };

  const handleCopy = async () => {
    if (!storeUrl) return;
    await navigator.clipboard.writeText(storeUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast({ title: "Link copied to clipboard" });
  };

  const handleShare = async () => {
    if (!storeUrl) return;

    if (navigator.share) {
      try {
        await navigator.share({
          title: storeName,
          text: `Check out my store: ${storeName}`,
          url: storeUrl,
        });
      } catch (error) {
        // User cancelled sharing
      }
    } else {
      handleCopy();
    }
  };

  const handlePrint = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow || !qrRef.current) return;

    const svg = qrRef.current.querySelector("svg");
    if (!svg) return;

    const svgData = new XMLSerializer().serializeToString(svg);

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${storeName} - QR Code</title>
          <style>
            body {
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              min-height: 100vh;
              margin: 0;
              font-family: system-ui, sans-serif;
            }
            .container {
              text-align: center;
              padding: 40px;
            }
            h1 {
              margin-bottom: 10px;
              font-size: 28px;
            }
            p {
              color: #666;
              margin-bottom: 30px;
            }
            svg {
              width: 300px;
              height: 300px;
            }
            .url {
              margin-top: 20px;
              font-size: 14px;
              color: #888;
              word-break: break-all;
            }
            @media print {
              .no-print { display: none; }
            }
          </style>
        </head>
        <body>
          <div class="container">
            <h1>${storeName}</h1>
            <p>Scan to visit our store</p>
            ${svgData}
            <p class="url">${storeUrl}</p>
          </div>
          <script>
            window.onload = () => {
              window.print();
              window.close();
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  if (!storeUsername) {
    return (
      <Card className="glass">
        <CardContent className="py-12 text-center">
          <QrCode className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
          <h3 className="mb-2 text-lg font-semibold">Set Up Your Store First</h3>
          <p className="text-muted-foreground">
            Configure a store username in Settings to generate your QR code.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass">
      <CardContent className="space-y-5 px-4 py-6 sm:space-y-6 sm:px-6">
        <div className="flex justify-center">
          <div
            ref={qrRef}
            className="w-full max-w-[220px] rounded-2xl bg-white p-4 shadow-lg sm:max-w-[260px] sm:p-6"
          >
            <QRCodeSVG
              value={storeUrl!}
              size={260}
              level="H"
              includeMargin
              fgColor={primaryColor}
              className="h-auto w-full"
            />
          </div>
        </div>

        <div className="space-y-1 text-center">
          <h3 className="text-base font-semibold sm:text-lg">{storeName}</h3>
          <p className="break-all text-xs text-muted-foreground sm:text-sm">{storeUrl}</p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Button variant="outline" className="w-full" onClick={handleDownload}>
            <Download className="mr-2 h-4 w-4" />
            Download
          </Button>
          <Button variant="outline" className="w-full" onClick={handleCopy}>
            {copied ? (
              <>
                <Check className="mr-2 h-4 w-4" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="mr-2 h-4 w-4" />
                Copy Link
              </>
            )}
          </Button>
          <Button variant="outline" className="w-full" onClick={handleShare}>
            <Share2 className="mr-2 h-4 w-4" />
            Share
          </Button>
          <Button variant="outline" className="w-full" onClick={handlePrint}>
            <Printer className="mr-2 h-4 w-4" />
            Print
          </Button>
        </div>

        <div className="space-y-2 rounded-lg bg-muted p-4">
          <h4 className="text-sm font-medium">Tips for using your QR code:</h4>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Print and display at your business location</li>
            <li>Add to flyers, business cards, or posters</li>
            <li>Share on social media for easy access</li>
            <li>Use in WhatsApp status or stories</li>
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}

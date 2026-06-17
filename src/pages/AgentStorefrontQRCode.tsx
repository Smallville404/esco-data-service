import { Card, CardContent } from "@/components/ui/card";
import StoreQRCode from "@/components/storefront/StoreQRCode";

export default function AgentStorefrontQRCode() {
  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Storefront QR Code</h1>
        <p className="text-muted-foreground">
          Share your storefront quickly with a scannable QR code.
        </p>
      </div>

      <Card className="glass">
        <CardContent className="mx-auto max-w-md py-6">
          <StoreQRCode />
        </CardContent>
      </Card>
    </div>
  );
}

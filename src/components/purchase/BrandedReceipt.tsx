import { useBranding } from "@/contexts/BrandingContext";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { CheckCircle2, Download, Share2, Receipt } from "lucide-react";
import { format } from "date-fns";

interface OrderDetails {
  id: string;
  phone_number: string;
  amount: number;
  network: string;
  size_gb: number;
  status: string;
  created_at: string;
  reference?: string | null;
}

interface BrandedReceiptProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: OrderDetails | null;
}

export function BrandedReceipt({ open, onOpenChange, order }: BrandedReceiptProps) {
  const { branding, isWhiteLabeled } = useBranding();

  if (!order) return null;

  const handleShare = async () => {
    const receiptText = `
${isWhiteLabeled && branding.businessName ? branding.businessName : "Rexamart"} - Order Receipt
━━━━━━━━━━━━━━━━━━━━
Order ID: #${order.id.slice(0, 8).toUpperCase()}
Date: ${format(new Date(order.created_at), "MMM dd, yyyy HH:mm")}
━━━━━━━━━━━━━━━━━━━━
Recipient: ${order.phone_number}
Network: ${order.network}
Data: ${order.size_gb}GB
Amount: GHS ${order.amount.toFixed(2)}
Status: ${order.status.toUpperCase()}
━━━━━━━━━━━━━━━━━━━━
Thank you for your purchase!
    `.trim();

    if (navigator.share) {
      try {
        await navigator.share({ text: receiptText });
      } catch {
        navigator.clipboard.writeText(receiptText);
      }
    } else {
      navigator.clipboard.writeText(receiptText);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm p-0 overflow-hidden">
        {/* Header with Branding */}
        <div className="bg-gradient-to-br from-primary to-primary/80 p-6 text-primary-foreground text-center">
          {isWhiteLabeled && branding.businessLogo ? (
            <img
              src={branding.businessLogo}
              alt={branding.businessName || "Business Logo"}
              className="h-12 w-12 mx-auto mb-3 rounded-xl object-cover bg-white/10"
            />
          ) : (
            <div className="h-12 w-12 mx-auto mb-3 rounded-xl bg-white/20 flex items-center justify-center">
              <Receipt className="h-6 w-6" />
            </div>
          )}
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-primary-foreground">
              {isWhiteLabeled && branding.businessName ? branding.businessName : "Rexamart"}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-primary-foreground/80 mt-1">Order Receipt</p>
        </div>

        {/* Receipt Content */}
        <div className="p-6 space-y-4">
          {/* Success Icon */}
          <div className="flex justify-center">
            <div className="h-16 w-16 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-600 dark:text-emerald-400" />
            </div>
          </div>

          <div className="text-center">
            <p className="text-sm text-muted-foreground">Transaction {order.status === "completed" ? "Successful" : "Processed"}</p>
            <p className="text-2xl font-bold text-foreground mt-1">GHS {order.amount.toFixed(2)}</p>
          </div>

          <Separator />

          {/* Order Details */}
          <div className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Order ID</span>
              <span className="font-mono font-medium">#{order.id.slice(0, 8).toUpperCase()}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Date & Time</span>
              <span className="font-medium">{format(new Date(order.created_at), "MMM dd, yyyy HH:mm")}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Recipient</span>
              <span className="font-medium">{order.phone_number}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Network</span>
              <span className="font-medium">{order.network}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Data Bundle</span>
              <span className="font-medium">{order.size_gb}GB</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Status</span>
              <span className={`font-medium capitalize ${order.status === "completed" ? "text-emerald-600" : "text-amber-600"}`}>
                {order.status}
              </span>
            </div>
            {order.reference && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Reference</span>
                <span className="font-mono text-xs">{order.reference.slice(0, 12)}...</span>
              </div>
            )}
          </div>

          <Separator />

          {/* Support Info */}
          {isWhiteLabeled && branding.supportWhatsapp && (
            <p className="text-xs text-center text-muted-foreground">
              Need help? Contact support via WhatsApp
            </p>
          )}

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-3 pt-2">
            <Button variant="outline" onClick={handleShare}>
              <Share2 className="h-4 w-4 mr-2" />
              Share
            </Button>
            <Button onClick={() => onOpenChange(false)}>
              <Download className="h-4 w-4 mr-2" />
              Done
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

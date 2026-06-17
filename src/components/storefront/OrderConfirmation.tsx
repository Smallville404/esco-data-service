import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  CheckCircle,
  XCircle,
  Loader2,
  Clock,
  Phone,
  Package,
  AlertTriangle,
  RefreshCw,
  Download,
  MapPin,
  ShoppingBag,
} from "lucide-react";
import { cn } from "@/lib/utils";
import "@/styles/storefront-order-success.css";

interface OrderDetails {
  orderId: string;
  reference?: string;
  amount: number;
  customerPhone: string;
  items: Array<{
    name: string;
    price: number;
  }>;
  storeName: string;
  storeUsername?: string;
  storeLogoUrl?: string;
  storePrimaryColor?: string;
  networkName?: string;
  networkLogoUrl?: string;
  checkerPin?: string;
  checkerSerial?: string;
  examType?: string;
}

type PaymentStatus = "polling" | "completed" | "failed" | "timeout" | "error";

interface OrderConfirmationProps {
  orderDetails: OrderDetails;
  onClose: () => void;
  onRetry?: () => void;
  initialStatus?: PaymentStatus;
  disablePolling?: boolean;
  nightMode?: boolean;
}

const MAX_POLL_ATTEMPTS = 15; // 2.5 minutes (15 * 10s)
const POLL_INTERVAL = 10000; // 10 seconds

export function OrderConfirmation({
  orderDetails,
  onClose,
  onRetry,
  initialStatus,
  disablePolling,
  nightMode = false,
}: OrderConfirmationProps) {
  const navigate = useNavigate();
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>(
    initialStatus ?? "polling"
  );
  const [pollCount, setPollCount] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [transactionId, setTransactionId] = useState<string | null>(null);
  const [completedAt, setCompletedAt] = useState<Date | null>(null);

  // Validate orderDetails to prevent crashes
  const formatDisplayOrderId = (orderId: string, reference: string) => {
    const key = orderId || reference;
    if (!key) return "—";
    return `#${String(key).slice(-8).toUpperCase()}`;
  };

  const safeOrderDetails = {
    orderId: orderDetails?.orderId || "",
    reference: orderDetails?.reference || "",
    amount: typeof orderDetails?.amount === "number" ? orderDetails.amount : 0,
    customerPhone: orderDetails?.customerPhone || "",
    items: Array.isArray(orderDetails?.items) ? orderDetails.items : [],
    storeName: orderDetails?.storeName || "Store",
    storeUsername: orderDetails?.storeUsername,
    storeLogoUrl: orderDetails?.storeLogoUrl,
    storePrimaryColor: orderDetails?.storePrimaryColor,
    networkName: orderDetails?.networkName,
    networkLogoUrl: orderDetails?.networkLogoUrl,
    checkerPin: orderDetails?.checkerPin,
    checkerSerial: orderDetails?.checkerSerial,
    examType: orderDetails?.examType,
  };

  const checkPaymentStatus = useCallback(async () => {
    if (disablePolling || paymentStatus !== "polling") return;

    try {
      console.log(
        `Polling payment status (${pollCount + 1}/${MAX_POLL_ATTEMPTS})...`
      );

      const { data, error } = await supabase.functions.invoke(
        "storefront-payment",
        {
          body: {
            action: "status",
            externalRef: safeOrderDetails.reference,
            orderId: safeOrderDetails.orderId,
          },
        }
      );

      if (error) {
        console.error("Status check error:", error);
        // Don't fail on network errors, keep polling
        return;
      }

      console.log("Payment status response:", data);

      if (data?.status === "completed") {
        setPaymentStatus("completed");
        setTransactionId(data.transactionId);
      } else if (data?.status === "failed") {
        setPaymentStatus("failed");
        setErrorMessage(data.message || "Payment was declined or cancelled.");
      }
      // Keep polling if still pending
    } catch (err: any) {
      console.error("Status check exception:", err);
      // Continue polling on errors
    }
  }, [disablePolling, safeOrderDetails.reference, safeOrderDetails.orderId, paymentStatus, pollCount]);

  useEffect(() => {
    if (disablePolling || paymentStatus !== "polling") return;

    if (pollCount >= MAX_POLL_ATTEMPTS) {
      setPaymentStatus("timeout");
      return;
    }

    const timer = setTimeout(() => {
      checkPaymentStatus();
      setPollCount((c) => c + 1);
    }, POLL_INTERVAL);

    return () => clearTimeout(timer);
  }, [disablePolling, pollCount, paymentStatus, checkPaymentStatus]);

  // Initial status check immediately
  useEffect(() => {
    if (disablePolling || paymentStatus !== "polling") return;
    const initialCheck = setTimeout(() => {
      checkPaymentStatus();
    }, 3000); // Wait 3 seconds before first check

    return () => clearTimeout(initialCheck);
  }, [disablePolling, paymentStatus, checkPaymentStatus]);

  useEffect(() => {
    if (paymentStatus === "completed" && !completedAt) {
      setCompletedAt(new Date());
    }
  }, [paymentStatus, completedAt]);

  const getStatusDisplay = () => {
    switch (paymentStatus) {
      case "polling":
        return {
          icon: <Clock className="h-7 w-7 text-amber-500 animate-pulse" />,
          title: "Awaiting Payment Approval",
          subtitle: "Please check your phone and approve the payment prompt",
          color: "text-amber-600",
          bgColor: "bg-amber-50/70",
        };
      case "completed":
        return {
          icon: <CheckCircle className="h-7 w-7 text-emerald-500" />,
          title: "Payment Successful!",
          subtitle: "Your order has been confirmed and is being processed",
          color: "text-emerald-600",
          bgColor: "bg-emerald-50/70",
        };
      case "failed":
        return {
          icon: <XCircle className="h-7 w-7 text-destructive" />,
          title: "Payment Failed",
          subtitle: errorMessage || "Your payment was declined or cancelled",
          color: "text-destructive",
          bgColor: "bg-red-50/70",
        };
      case "timeout":
        return {
          icon: <AlertTriangle className="h-7 w-7 text-amber-500" />,
          title: "Payment Status Unknown",
          subtitle:
            "We couldn't confirm your payment. If you approved the prompt, your order will be processed.",
          color: "text-amber-600",
          bgColor: "bg-amber-50/70",
        };
      case "error":
        return {
          icon: <XCircle className="h-7 w-7 text-destructive" />,
          title: "Something Went Wrong",
          subtitle: errorMessage || "An error occurred while checking payment status",
          color: "text-destructive",
          bgColor: "bg-red-50/70",
        };
    }
  };

  const status = getStatusDisplay();
  const progressPercent = Math.min(
    100,
    Math.round((pollCount / MAX_POLL_ATTEMPTS) * 100)
  );
  const showSuccessAnimation = paymentStatus === "completed";
  const maskedPhone = safeOrderDetails.customerPhone
    ? `xxxx${safeOrderDetails.customerPhone.slice(-4)}`
    : "xxxx";
  const completedDate = completedAt || new Date();
  const visibleItems = safeOrderDetails.items.slice(0, 2);
  const extraItems = Math.max(0, safeOrderDetails.items.length - visibleItems.length);
  const networkName = safeOrderDetails.networkName;
  const networkLogoUrl = safeOrderDetails.networkLogoUrl;

  const handleTrackOrder = () => {
    try {
      const storeQuery = safeOrderDetails.storeUsername
        ? `?store=${safeOrderDetails.storeUsername}`
        : "";
      navigate(`/track${storeQuery}`);
    } catch (err) {
      console.error("Navigation error:", err);
    }
  };

  const handleDownloadReceipt = () => {
    try {
      const receiptWindow = window.open("", "_blank", "width=720,height=920");
      if (!receiptWindow) return;

      const completedDateLocal = completedAt || new Date();
      const formattedDate = completedDateLocal.toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
      const receiptMaskedPhone = safeOrderDetails.customerPhone
        ? `xxxx${safeOrderDetails.customerPhone.slice(-4)}`
        : "xxxx";
      const networkMarkup = networkName
        ? `
            <div class="row">
              <span>Network</span>
              <span class="network-pill">
                ${networkLogoUrl ? `<img src="${networkLogoUrl}" alt="${networkName}" />` : ""}
                ${networkName}
              </span>
            </div>
          `
        : "";

      const itemsHtml = safeOrderDetails.items
        .map(
          (item) => `
            <div class="row">
              <span>${item?.name || "Item"}</span>
              <strong>GHS ${(typeof item?.price === "number" ? item.price : 0).toFixed(2)}</strong>
            </div>
          `
        )
        .join("");

      const brandName = safeOrderDetails.storeName || "Receipt";
      const brandLogo = safeOrderDetails.storeLogoUrl
        ? `<img src="${safeOrderDetails.storeLogoUrl}" class="logo" alt="${brandName}" />`
        : `<div class="logo-fallback">${brandName.slice(0, 1)}</div>`;
      const accentColor = safeOrderDetails.storePrimaryColor || "#16a34a";

      receiptWindow.document.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="UTF-8" />
            <title>Receipt</title>
            <style>
              body {
                margin: 0;
                font-family: "Segoe UI", Arial, sans-serif;
                background: #f5f6f8;
                color: #111827;
              }
              .sheet {
                max-width: 720px;
                margin: 32px auto;
                background: #ffffff;
                border-radius: 20px;
                box-shadow: 0 24px 60px rgba(15, 23, 42, 0.12);
                overflow: hidden;
              }
              .header {
                padding: 28px 32px 16px;
                text-align: center;
                border-bottom: 1px solid #e5e7eb;
              }
              .logo {
                width: 64px;
                height: 64px;
                border-radius: 16px;
                object-fit: cover;
                margin-bottom: 12px;
                border: 1px solid #e5e7eb;
              }
              .logo-fallback {
                width: 64px;
                height: 64px;
                border-radius: 16px;
                background: #eef2ff;
                color: ${accentColor};
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 28px;
                font-weight: 700;
                margin: 0 auto 12px;
              }
              .badge {
                display: inline-flex;
                align-items: center;
                gap: 8px;
                border: 2px solid ${accentColor};
                color: ${accentColor};
                border-radius: 999px;
                padding: 8px 16px;
                font-weight: 600;
                margin: 12px auto 0;
              }
              .content {
                padding: 24px 32px 32px;
              }
              h1 {
                margin: 0;
                font-size: 20px;
              }
              p {
                margin: 6px 0 0;
                color: #6b7280;
                font-size: 13px;
              }
              .section-title {
                font-size: 13px;
                font-weight: 600;
                margin-top: 18px;
                color: #6b7280;
                text-transform: uppercase;
                letter-spacing: 0.08em;
              }
              .row {
                display: flex;
                justify-content: space-between;
                align-items: center;
                padding: 10px 0;
                border-bottom: 1px dashed #e5e7eb;
                font-size: 14px;
              }
              .row:last-child {
                border-bottom: none;
              }
              .total {
                display: flex;
                justify-content: space-between;
                align-items: center;
                padding: 14px 16px;
                border-radius: 12px;
                background: #f9fafb;
                font-size: 16px;
                font-weight: 700;
                margin-top: 16px;
                color: ${accentColor};
              }
              .network-pill {
                display: inline-flex;
                align-items: center;
                gap: 8px;
                font-weight: 600;
              }
              .network-pill img {
                width: 20px;
                height: 20px;
                border-radius: 50%;
                object-fit: cover;
                border: 1px solid #e5e7eb;
              }
              .footer {
                text-align: center;
                font-size: 12px;
                color: #6b7280;
                padding: 0 32px 28px;
              }
              @media print {
                body { background: #fff; }
                .sheet { box-shadow: none; margin: 0; }
              }
            </style>
          </head>
          <body>
            <div class="sheet">
              <div class="header">
                ${brandLogo}
                <h1>${brandName}</h1>
                <p>Payment Receipt</p>
                <div class="badge">Payment Successful</div>
              </div>
              <div class="content">
                <div class="section-title">Order Details</div>
                <div class="row"><span>Order ID</span><strong>${formatDisplayOrderId(safeOrderDetails.orderId, safeOrderDetails.reference)}</strong></div>
                <div class="row"><span>Receipt Number</span><strong>${safeOrderDetails.orderId || safeOrderDetails.reference || "—"}</strong></div>
                <div class="row"><span>Recipient</span><strong>${safeOrderDetails.customerPhone}</strong></div>
                ${networkMarkup}
                <div class="row"><span>Payment Method</span><strong>${receiptMaskedPhone}</strong></div>
                <div class="row"><span>Date</span><strong>${formattedDate}</strong></div>

                <div class="section-title">Products</div>
                ${itemsHtml}

                <div class="total">
                  <span>Total Amount</span>
                  <span>GHS ${safeOrderDetails.amount.toFixed(2)}</span>
                </div>
              </div>
              <div class="footer">Thank you for your purchase.</div>
            </div>
            <script>
              window.onload = () => {
                window.print();
              };
              window.onafterprint = () => {
                window.close();
              };
            </script>
          </body>
        </html>
      `);
      receiptWindow.document.close();
    } catch (err) {
      console.error("Receipt download error:", err);
    }
  };

  if (paymentStatus === "completed") {
    const orderIdShort = formatDisplayOrderId(
      safeOrderDetails.orderId,
      safeOrderDetails.reference
    );
    const formattedDate = completedDate.toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    const formattedDateShort = completedDate.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    return (
      <div className="sneat-order-success">
        <div className="sneat-order-success__hero">
          <div className="sneat-order-success__icon-wrap" aria-hidden>
            <CheckCircle strokeWidth={2.25} />
          </div>
          <h2 className="sneat-order-success__title">Payment Successful</h2>
          <p className="sneat-order-success__subtitle">
            {safeOrderDetails.checkerPin
              ? "Your checker PIN is below. Save it — it was also sent via SMS."
              : "Your receipt is ready. We will deliver your order soonest."}
          </p>
          <div className="sneat-order-success__amount-pill">
            <span>GHS {safeOrderDetails.amount.toFixed(2)}</span>
            <span className="dot" aria-hidden />
            <span>{formattedDateShort}</span>
          </div>
        </div>

        <div className="sneat-order-success__body">
          <div className="sneat-order-success__card">
            <p className="sneat-order-success__section-title">Order Details</p>
            <dl className="sneat-order-success__rows">
              <div className="sneat-order-success__row">
                <dt>Order ID</dt>
                <dd>{orderIdShort}</dd>
              </div>
              <div className="sneat-order-success__row">
                <dt>Recipient</dt>
                <dd>{safeOrderDetails.customerPhone || "—"}</dd>
              </div>
              {networkName && (
                <div className="sneat-order-success__row">
                  <dt>Network</dt>
                  <dd>
                    <span className="sneat-order-success__network">
                      {networkLogoUrl && (
                        <img src={networkLogoUrl} alt="" />
                      )}
                      {networkName}
                    </span>
                  </dd>
                </div>
              )}
              <div className="sneat-order-success__row">
                <dt>Date</dt>
                <dd>{formattedDate}</dd>
              </div>
            </dl>
          </div>

          {safeOrderDetails.checkerPin && (
            <div className="sneat-order-success__card sneat-order-success__card--highlight">
              <p className="sneat-order-success__section-title">
                {safeOrderDetails.examType || "Result"} Checker PIN
              </p>
              <dl className="sneat-order-success__rows">
                <div className="sneat-order-success__row">
                  <dt>PIN</dt>
                  <dd className="sneat-order-success__pin-value">{safeOrderDetails.checkerPin}</dd>
                </div>
                {safeOrderDetails.checkerSerial && (
                  <div className="sneat-order-success__row">
                    <dt>Serial</dt>
                    <dd className="sneat-order-success__pin-value">{safeOrderDetails.checkerSerial}</dd>
                  </div>
                )}
              </dl>
            </div>
          )}

          <div className="sneat-order-success__card">
            <p className="sneat-order-success__section-title">Product Details</p>
            {visibleItems.map((item, index) => (
              <div key={index} className="sneat-order-success__product">
                <span className="sneat-order-success__product-name">{item?.name || "Item"}</span>
                <span className="sneat-order-success__product-price">
                  GHS {(typeof item?.price === "number" ? item.price : 0).toFixed(2)}
                </span>
              </div>
            ))}
            {extraItems > 0 && (
              <p className="sneat-order-success__subtitle" style={{ marginBottom: "0.5rem" }}>
                +{extraItems} more item{extraItems === 1 ? "" : "s"}
              </p>
            )}
          </div>
        </div>

        <div className="sneat-order-success__actions">
          <button type="button" className="sneat-order-success__btn sneat-order-success__btn--outline" onClick={handleTrackOrder}>
            <MapPin />
            Track Order
          </button>
          <button type="button" className="sneat-order-success__btn sneat-order-success__btn--outline" onClick={handleDownloadReceipt}>
            <Download />
            Download Receipt (PDF)
          </button>
          <button type="button" className="sneat-order-success__btn sneat-order-success__btn--primary" onClick={onClose}>
            <ShoppingBag />
            Go Back to Shop
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className={`overflow-hidden rounded-2xl border bg-background shadow-xl${nightMode ? " storefront-order-success" : ""}`}>
        <div className="bg-gradient-to-r from-primary/10 via-primary/5 to-background px-6 py-5">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">
            Payment Status
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-foreground">
                {safeOrderDetails.storeName}
              </h2>
              <p className="text-xs text-muted-foreground">
                Order ID: #{safeOrderDetails.orderId.slice(0, 8).toUpperCase()}
              </p>
            </div>
            <div className="rounded-full bg-white/80 px-3 py-1 text-sm font-semibold text-primary shadow-sm">
              GHS {safeOrderDetails.amount.toFixed(2)}
            </div>
          </div>
        </div>

        <div className="space-y-6 px-6 py-5">
          <div
            className={cn(
              "rounded-2xl border px-4 py-4 text-center",
              status.bgColor
            )}
          >
            <div
              className={cn(
                "mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/90 shadow-sm",
                showSuccessAnimation && "animate-in zoom-in-95 fade-in-0"
              )}
            >
              {status.icon}
            </div>
            <h3 className={cn("text-base font-semibold", status.color)}>
              {status.title}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {status.subtitle}
            </p>

            {paymentStatus === "polling" && (
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Checking payment status... {progressPercent}%</span>
                </div>
                <div className="rounded-xl border bg-background/70 px-3 py-2 text-xs text-muted-foreground">
                  <div className="flex items-start gap-2">
                    <Phone className="mt-0.5 h-4 w-4 text-primary" />
                    <div className="space-y-1">
                      <p className="font-semibold text-foreground">
                        Please check your phone to approve the prompt.
                      </p>
                      <p>
                        If you don't receive a prompt, dial *170#, select Wallet (7), then My Approvals (3) to
                        complete payment.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <Card className="border shadow-sm">
            <CardContent className="space-y-4 pt-5">
              <div className="flex items-center justify-between gap-3 border-b pb-3">
                <div className="flex items-center gap-3">
                  <Package className="h-5 w-5 text-primary" />
                  <div>
                    <p className="text-sm font-semibold">Order Summary</p>
                    <p className="text-xs text-muted-foreground">
                      Payment phone: {safeOrderDetails.customerPhone}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                  {safeOrderDetails.items.length} item
                  {safeOrderDetails.items.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="max-h-32 space-y-2 overflow-auto pr-1">
                {safeOrderDetails.items.map((item, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between text-sm"
                  >
                    <span>{item?.name || "Item"}</span>
                    <span className="font-medium">GHS {(typeof item?.price === "number" ? item.price : 0).toFixed(2)}</span>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-sm font-semibold">
                <span>Total</span>
                <span className="text-primary">
                  GHS {safeOrderDetails.amount.toFixed(2)}
                </span>
              </div>

              {transactionId && (
                <div className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
                  Transaction ID: {transactionId}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-3 border-t bg-muted/30 px-6 py-4">
          {paymentStatus === "polling" && (
            <Button
              variant="outline"
              onClick={() => {
                checkPaymentStatus();
                setPollCount((c) => c + 1);
              }}
              className="w-full"
            >
              <RefreshCw className="mr-2 h-4 w-4" />
              Check Now
            </Button>
          )}

          {(paymentStatus === "failed" || paymentStatus === "error") && onRetry && (
            <Button variant="glow" onClick={onRetry} className="w-full">
              <RefreshCw className="mr-2 h-4 w-4" />
              Try Again
            </Button>
          )}

          <Button
            variant="outline"
            onClick={onClose}
            className="w-full"
          >
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}

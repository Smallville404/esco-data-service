import { format } from "date-fns";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  History,
  Loader2,
  ShoppingCart,
  Wallet,
} from "lucide-react";
import type { UseMutationResult } from "@tanstack/react-query";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import wassceLogo from "@/assets/wassce.png";
import beceLogo from "@/assets/bece.png";

export interface ResultCheckerPinRow {
  id: string;
  exam_type: string;
  pin: string;
  serial_number: string;
  price: number;
  sold_at: string | null;
}

interface ResultsCheckerMerchantViewProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  stockCounts: { wassce: number; bece: number };
  stockPrices: { wassce: number; bece: number };
  stockLoading?: boolean;
  walletBalance: number | undefined;
  agentPurchases: ResultCheckerPinRow[] | undefined;
  agentPurchasesLoading: boolean;
  revealedPins: Set<string>;
  onToggleRevealPin: (pinId: string) => void;
  onCopy: (text: string, fieldId: string) => void;
  copiedField: string | null;
  purchaseDialog: { type: "WASSCE" | "BECE"; price: number } | null;
  onPurchaseDialogChange: (open: boolean) => void;
  onOpenPurchase: (type: "WASSCE" | "BECE", price: number) => void;
  purchasePinMutation: UseMutationResult<
    ResultCheckerPinRow,
    Error,
    { examType: string; price: number },
    unknown
  >;
}

export function ResultsCheckerMerchantView({
  activeTab,
  onTabChange,
  stockCounts,
  stockPrices,
  stockLoading = false,
  walletBalance,
  agentPurchases,
  agentPurchasesLoading,
  revealedPins,
  onToggleRevealPin,
  onCopy,
  copiedField,
  purchaseDialog,
  onPurchaseDialogChange,
  onOpenPurchase,
  purchasePinMutation,
}: ResultsCheckerMerchantViewProps) {
  const canBuyWassce = !stockLoading && stockCounts.wassce > 0 && stockPrices.wassce > 0;
  const canBuyBece = !stockLoading && stockCounts.bece > 0 && stockPrices.bece > 0;
  const balance = walletBalance ?? 0;
  const purchaseCount = agentPurchases?.length ?? 0;

  const examProducts = [
    {
      type: "WASSCE" as const,
      label: "WASSCE",
      subtitle: "West African Senior School Certificate Examination",
      logo: wassceLogo,
      stock: stockCounts.wassce,
      price: stockPrices.wassce,
      canBuy: canBuyWassce,
    },
    {
      type: "BECE" as const,
      label: "BECE",
      subtitle: "Basic Education Certificate Examination",
      logo: beceLogo,
      stock: stockCounts.bece,
      price: stockPrices.bece,
      canBuy: canBuyBece,
    },
  ];

  const formattedBalance = balance.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return (
    <div className="results-checker-sneat-page mx-auto w-full min-w-0 max-w-3xl space-y-4 animate-fade-in pb-4">
      {/* Hero — matches AFA registration header */}
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-b from-[#e8f4fd] via-[#f0f7fc] to-[#f8fafc] px-4 pb-5 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-flex rounded-md bg-[#fff7ed] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#f97316]">
              Results Checker
            </span>
            <h1 className="mt-2 text-xl font-bold leading-tight text-[#1e2a3b] sm:text-2xl">
              Buy WAEC checker PINs
            </h1>
          </div>
          <div className="shrink-0 rounded-xl border border-white/90 bg-white px-3 py-2 shadow-sm">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#fff7ed]">
                <Wallet className="h-4 w-4 text-[#f97316]" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-[#8a94a6]">Wallet</p>
                <p className="text-sm font-bold text-[#1e2a3b]">
                  <span className="text-[13px] font-medium text-[#7b8494]">GHS </span>
                  {formattedBalance}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="rc-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "stock"}
          className={cn("rc-tab", activeTab === "stock" && "active")}
          onClick={() => onTabChange("stock")}
        >
          <ShoppingCart className="rc-tab-icon" />
          <span className="rc-tab-label">
            <span>Buy PIN</span>
            <small>Select exam type</small>
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "history"}
          className={cn("rc-tab", activeTab === "history" && "active")}
          onClick={() => onTabChange("history")}
        >
          <History className="rc-tab-icon" />
          <span className="rc-tab-label">
            <span>My PINs</span>
            <small>{purchaseCount} purchased</small>
          </span>
          <span className="rc-tab-count">{purchaseCount}</span>
        </button>
      </div>

      {activeTab === "stock" && (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-[#fff1dc] bg-[#fff8eb] px-4 py-3">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#f5a400]" />
            <p className="text-xs leading-relaxed text-[#8b6914] sm:text-sm">
              <strong className="font-semibold">Important:</strong> PINs are single-use and non-refundable.
              Keep your PIN and serial number safe after purchase.
            </p>
          </div>

          <div className="overflow-hidden rounded-xl border border-[#e4e6eb] bg-white shadow-sm">
            <div className="border-b border-[#e4e6eb] px-4 py-3">
              <h2 className="text-base font-semibold text-[#384152]">Select exam type</h2>
            </div>
            <div className="space-y-3 p-4">
              {examProducts.map((exam) => (
                <div
                  key={exam.type}
                  className={cn(
                    "rounded-xl border border-[#e4e6eb] bg-[#f8f9fb] p-3 transition-opacity sm:p-4",
                    !exam.canBuy && "opacity-60",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#e4e6eb] bg-white">
                        <img src={exam.logo} alt={exam.label} className="h-8 w-8 object-contain" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-base font-semibold text-[#384152]">{exam.label}</p>
                        <p className="mt-0.5 text-xs text-[#8a94a6] line-clamp-2">{exam.subtitle}</p>
                        {stockLoading ? (
                          <span className="mt-1.5 inline-flex rounded-md bg-[#eceef2] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#8a94a6]">
                            Checking stock…
                          </span>
                        ) : exam.canBuy ? (
                          <span className="mt-1.5 inline-flex rounded-md bg-[#e8f8ef] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#00a76f]">
                            {exam.stock} in stock
                          </span>
                        ) : exam.price <= 0 ? (
                          <span className="mt-1.5 inline-flex rounded-md bg-[#eceef2] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#8a94a6]">
                            Unavailable
                          </span>
                        ) : (
                          <span className="mt-1.5 inline-flex rounded-md bg-[#eceef2] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#8a94a6]">
                            Out of stock
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-[#8a94a6]">
                        Price
                      </p>
                      <p className="text-lg font-bold text-[#f97316]">
                        {exam.price > 0 ? (
                          <>
                            <span className="text-sm font-medium text-[#7b8494]">GHS </span>
                            {exam.price.toFixed(2)}
                          </>
                        ) : (
                          "—"
                        )}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!exam.canBuy}
                    onClick={() => onOpenPurchase(exam.type, exam.price)}
                    className="rc-btn-primary mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ShoppingCart className="h-4 w-4" />
                    Buy {exam.label} PIN
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === "history" && (
        <div className="overflow-hidden rounded-xl border border-[#e4e6eb] bg-white shadow-sm">
          <div className="border-b border-[#e4e6eb] px-4 py-3">
            <h2 className="text-base font-semibold text-[#384152]">My purchased PINs</h2>
            <p className="mt-0.5 text-xs text-[#8a94a6]">Reveal, copy, and keep your credentials safe</p>
          </div>

          {agentPurchasesLoading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-[#f97316]" />
            </div>
          ) : !agentPurchases?.length ? (
            <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#fff7ed]">
                <History className="h-7 w-7 text-[#f97316]" />
              </div>
              <h3 className="text-base font-semibold text-[#384152]">No purchases yet</h3>
              <p className="mt-1 max-w-xs text-sm text-[#8a94a6]">
                PINs you buy will appear here with reveal and copy options.
              </p>
              <button
                type="button"
                className="rc-btn-primary mt-5 inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white"
                onClick={() => onTabChange("stock")}
              >
                <ShoppingCart className="h-4 w-4" />
                Buy a PIN
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#e4e6eb]">
              {agentPurchases.map((pin) => {
                const revealed = revealedPins.has(pin.id);
                return (
                  <div key={pin.id} className="p-4 transition-colors hover:bg-[#f8f9fb] sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            "inline-flex rounded-md px-2 py-0.5 text-[11px] font-bold uppercase",
                            pin.exam_type === "WASSCE"
                              ? "bg-[#e7e7ff] text-[#f97316]"
                              : "bg-[#e8f8ef] text-[#00a76f]",
                          )}
                        >
                          {pin.exam_type}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs text-[#697a8d]">
                          <Clock className="h-3 w-3" />
                          {pin.sold_at
                            ? format(new Date(pin.sold_at), "MMM d, yyyy · HH:mm")
                            : "—"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-[#233446]">
                          GHS {pin.price.toFixed(2)}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#e8f8ef] px-2 py-0.5 text-[11px] font-semibold text-[#00a76f]">
                          <CheckCircle2 className="h-3 w-3" />
                          Purchased
                        </span>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      {[
                        { label: "PIN", value: pin.pin, fieldId: `pin-${pin.id}` },
                        { label: "Serial number", value: pin.serial_number, fieldId: `serial-${pin.id}` },
                      ].map((field) => (
                        <div
                          key={field.fieldId}
                          className="rounded-lg border border-[#e4e6eb] bg-white px-3 py-2.5"
                        >
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8a94a6]">
                            {field.label}
                          </p>
                          <div className="mt-1.5 flex items-center gap-1">
                            <span className="min-w-0 flex-1 break-all font-mono text-sm font-semibold text-[#384152]">
                              {revealed ? field.value : "••••••••••••"}
                            </span>
                            <button
                              type="button"
                              className="rc-icon-btn"
                              onClick={() => onToggleRevealPin(pin.id)}
                              aria-label={revealed ? "Hide" : "Reveal"}
                            >
                              {revealed ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                            {revealed && (
                              <button
                                type="button"
                                className="rc-icon-btn"
                                onClick={() => onCopy(field.value, field.fieldId)}
                                aria-label="Copy"
                              >
                                {copiedField === field.fieldId ? (
                                  <Check className="h-4 w-4 text-[#00a76f]" />
                                ) : (
                                  <Copy className="h-4 w-4" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <AlertDialog
        open={!!purchaseDialog}
        onOpenChange={(open) => !open && onPurchaseDialogChange(false)}
      >
        <AlertDialogContent className="rounded-xl border-[#e6e9ef] sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[#233446]">Confirm purchase</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-[#697a8d]">
                <p>
                  You are about to purchase a{" "}
                  <strong className="text-[#233446]">{purchaseDialog?.type}</strong> Result Checker PIN
                  for{" "}
                  <strong className="text-[#f97316]">
                    GHS {purchaseDialog?.price.toFixed(2)}
                  </strong>
                  .
                </p>
                <div className="rounded-lg border border-[#fff1dc] bg-[#fff8eb] px-3 py-2.5 text-[#8b6914]">
                  This PIN is single-use and <strong>non-refundable</strong> once purchased.
                </div>
                <p>
                  Wallet balance:{" "}
                  <strong className="text-[#233446]">GHS {balance.toFixed(2)}</strong>
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            <AlertDialogCancel className="rounded-lg border-[#e6e9ef]">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                purchaseDialog &&
                purchasePinMutation.mutate({
                  examType: purchaseDialog.type,
                  price: purchaseDialog.price,
                })
              }
              disabled={
                purchasePinMutation.isPending ||
                balance < (purchaseDialog?.price || 0)
              }
              className="rc-btn-primary rounded-lg border-0 text-white hover:opacity-95"
            >
              {purchasePinMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Processing…
                </>
              ) : balance < (purchaseDialog?.price || 0) ? (
                "Insufficient balance"
              ) : (
                "Confirm purchase"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle,
  Loader2,
  Send,
  Smartphone,
  X,
} from "lucide-react";
import { getNetworkLogo } from "./quickStorefrontNetwork";
import { StorefrontPlanGrid } from "./StorefrontPlanGrid";
import type { QuickPlanOption } from "./quickStorefrontTypes";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GH_REGIONS, CARD_TYPES, FARM_PRODUCE, AFA_OCCUPATION } from "./quickStorefrontConstants";

export type { QuickPlanOption } from "./quickStorefrontTypes";

interface QuickPurchaseDialogProps {
  open: boolean;
  onClose: () => void;
  networkName: string;
  networkLogo?: string;
  productType: "standard" | "afa" | "checker";
  plans: QuickPlanOption[];
  afaPrice?: number;
  checkerPrice?: number;
  primaryColor: string;
  isProcessing: boolean;
  paymentError: string | null;
  requiresOtp: boolean;
  isSubmittingOtp: boolean;
  paymentStatus: "idle" | "polling" | "completed" | "failed" | "timeout" | "error";
  pollProgress: number;
  paymentPromptMessage?: string | null;
  isPaystack: boolean;
  feePercentage: number;
  calculateTotalWithFee: (amount: number) => number;
  onContinue: (payload: {
    planId: string;
    beneficiaryPhone: string;
    paymentPhone: string;
    afaName?: string;
    afaCardId?: string;
    afaFarmProduce?: string;
    afaRegion?: string;
    afaCardType?: string;
    afaPhone?: string;
  }) => void;
  onSubmitOtp: (otp: string) => void;
  onCancelPayment: () => void;
  nightMode?: boolean;
}

export function QuickPurchaseDialog({
  open,
  onClose,
  networkName,
  networkLogo,
  productType,
  plans,
  afaPrice,
  checkerPrice,
  primaryColor,
  isProcessing,
  paymentError,
  requiresOtp,
  isSubmittingOtp,
  paymentStatus,
  pollProgress,
  paymentPromptMessage,
  isPaystack,
  feePercentage,
  calculateTotalWithFee,
  onContinue,
  onSubmitOtp,
  onCancelPayment,
  nightMode = false,
}: QuickPurchaseDialogProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [beneficiaryPhone, setBeneficiaryPhone] = useState("");
  const [paymentPhone, setPaymentPhone] = useState("");
  const [beneficiaryConfirmed, setBeneficiaryConfirmed] = useState(false);
  const [warningExpanded, setWarningExpanded] = useState(false);
  const [otpDigits, setOtpDigits] = useState(["", "", "", "", "", ""]);

  const [afaName, setAfaName] = useState("");
  const [afaPhone, setAfaPhone] = useState("");
  const [afaCardId, setAfaCardId] = useState("");
  const [afaFarmProduce, setAfaFarmProduce] = useState("");
  const [afaRegion, setAfaRegion] = useState("");
  const [afaCardType, setAfaCardType] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const paymentSectionRef = useRef<HTMLDivElement>(null);
  const paymentPhoneRef = useRef<HTMLInputElement>(null);

  const handlePlanSelect = (planId: string) => {
    setSelectedPlanId(planId);
    window.setTimeout(() => {
      const target = paymentSectionRef.current;
      const scrollParent = target?.closest(".dialog-scroll") as HTMLElement | null;
      if (target && scrollParent) {
        const parentTop = scrollParent.getBoundingClientRect().top;
        const targetTop = target.getBoundingClientRect().top;
        scrollParent.scrollTo({
          top: scrollParent.scrollTop + (targetTop - parentTop) - 12,
          behavior: "smooth",
        });
      } else {
        target?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      paymentPhoneRef.current?.focus({ preventScroll: true });
    }, 120);
  };

  useEffect(() => {
    if (!open) {
      setStep(1);
      setSelectedPlanId("");
      setBeneficiaryPhone("");
      setPaymentPhone("");
      setBeneficiaryConfirmed(false);
      setOtpDigits(["", "", "", "", "", ""]);
      setAfaName("");
      setAfaPhone("");
      setAfaCardId("");
      setAfaFarmProduce("");
      setAfaRegion("");
      setAfaCardType("");
      return;
    }

    if (plans.length === 1 && paymentStatus === "idle" && !requiresOtp) {
      setSelectedPlanId(plans[0].id);
    }
  }, [open, plans, paymentStatus, requiresOtp]);

  useLayoutEffect(() => {
    if (!open) return;
    scrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }, [open, productType, step]);

  useEffect(() => {
    if (!open) return;
    if (requiresOtp || paymentStatus === "polling") {
      setStep(2);
    }
  }, [open, requiresOtp, paymentStatus]);

  const selectedPlan = plans.find((p) => p.id === selectedPlanId);
  const basePrice =
    productType === "afa"
      ? afaPrice || 0
      : productType === "checker"
        ? checkerPrice || plans[0]?.price || 0
        : selectedPlan?.price || 0;
  const totalPrice = calculateTotalWithFee(basePrice);

  const canContinue = useMemo(() => {
    if (productType === "afa") {
      return (
        !!afaName &&
        !!afaPhone &&
        !!afaCardId &&
        !!afaFarmProduce &&
        !!afaRegion &&
        !!afaCardType &&
        !!paymentPhone &&
        paymentPhone.length >= 10
      );
    }
    if (productType === "checker") {
      return beneficiaryPhone.length >= 10 && paymentPhone.length >= 10;
    }
    return (
      !!selectedPlanId &&
      beneficiaryPhone.length >= 10 &&
      paymentPhone.length >= 10 &&
      beneficiaryConfirmed
    );
  }, [
    productType,
    selectedPlanId,
    beneficiaryPhone,
    paymentPhone,
    beneficiaryConfirmed,
    afaName,
    afaPhone,
    afaCardId,
    afaFarmProduce,
    afaRegion,
    afaCardType,
  ]);

  const handleOtpChange = (index: number, value: string) => {
    const digits = value.replace(/\D/g, "");
    if (digits.length > 1) {
      const spread = ["", "", "", "", "", ""];
      digits.slice(0, 6).split("").forEach((d, i) => {
        spread[i] = d;
      });
      setOtpDigits(spread);
      const focusIndex = Math.min(digits.length, 5);
      document.querySelector<HTMLInputElement>(`.otp-input[data-index="${focusIndex}"]`)?.focus();
      return;
    }
    const digit = digits.slice(-1);
    const next = [...otpDigits];
    next[index] = digit;
    setOtpDigits(next);
    if (digit && index < 5) {
      document.querySelector<HTMLInputElement>(`.otp-input[data-index="${index + 1}"]`)?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const spread = ["", "", "", "", "", ""];
    pasted.split("").forEach((d, i) => {
      spread[i] = d;
    });
    setOtpDigits(spread);
    document.querySelector<HTMLInputElement>(`.otp-input[data-index="${Math.min(pasted.length, 5)}"]`)?.focus();
  };

  const otpValue = otpDigits.join("");

  if (!open) return null;

  return (
    <div
      id="dialogOverlay"
      className={`dialog-overlay${open ? " show" : ""}${nightMode ? " storefront-night-dialog" : ""}`}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      role="presentation"
    >
      <div
        className={`dialog-content${productType === "afa" ? " dialog-content--afa" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialogNetworkName"
      >
        <div className="dialog-scroll" ref={scrollRef}>
          <div className="dialog-header">
            <h4 className="dialog-title" id="dialogTitle">
              <img
                id="dialogIcon"
                src={networkLogo || getNetworkLogo(networkName)}
                alt=""
                className="dialog-icon"
              />
              <span id="dialogNetworkName">{networkName}</span>
            </h4>
            <button type="button" className="dialog-close-btn" aria-label="Close" onClick={onClose}>
              <X className="h-[18px] w-[18px]" />
            </button>
          </div>

          {paymentError && (
            <div
              style={{
                marginBottom: 10,
                padding: "10px 12px",
                fontSize: 13,
                borderRadius: 8,
                background: "#fee2e2",
                color: "#991b1b",
                display: "flex",
                gap: 8,
                alignItems: "flex-start",
              }}
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{paymentError}</span>
            </div>
          )}

          <div className="payment-steps" aria-label="Purchase progress">
            <div className={`step-indicator${step === 1 ? " active" : ""}`} data-step="1">
              <div className="step-circle">
                <Smartphone className="h-3.5 w-3.5" />
              </div>
              <div className="step-label">Details</div>
            </div>
            <div className="step-connector" />
            <div className={`step-indicator${step === 2 ? " active" : ""}`} data-step="2">
              <div className="step-circle">
                <CheckCircle className="h-3.5 w-3.5" />
              </div>
              <div className="step-label">{requiresOtp ? "OTP" : "Payment"}</div>
            </div>
          </div>

          {step === 1 && (
            <div id="paymentStep1" className="payment-step active">
              <div className="form-section">
                {productType === "standard" && (
                  <>
                    <div className="form-field-group">
                      <p className="form-field-group-title">Who receives the data</p>
                      <div>
                        <label className="form-label" htmlFor="phoneInput">
                          Beneficiary number
                        </label>
                        <input
                          id="phoneInput"
                          type="tel"
                          inputMode="numeric"
                          placeholder="0240000000"
                          className="form-input"
                          maxLength={10}
                          value={beneficiaryPhone}
                          onChange={(e) => {
                            setBeneficiaryPhone(e.target.value.replace(/\D/g, "").slice(0, 10));
                            setBeneficiaryConfirmed(false);
                          }}
                        />
                        <p className={`number-confirmation-warning${beneficiaryPhone.length >= 10 ? " show" : ""}${warningExpanded ? " is-expanded" : ""}`}>
                          <span className="warning-short">
                            <strong>Important:</strong> Wrong number = no refund. Double-check before paying.
                          </span>
                          <span className="warning-full">
                            This number cannot be changed once payment is sent. There are no refunds or reversals for wrong beneficiary numbers.
                          </span>
                          <button
                            type="button"
                            className="warning-expand-btn"
                            onClick={() => setWarningExpanded(!warningExpanded)}
                          >
                            {warningExpanded ? "Show less" : "Learn more"}
                          </button>
                        </p>
                        <label
                          className={`beneficiary-confirm${beneficiaryPhone.length >= 10 ? " show" : ""}`}
                          htmlFor="beneficiaryConfirmCheckbox"
                        >
                          <input
                            id="beneficiaryConfirmCheckbox"
                            type="checkbox"
                            checked={beneficiaryConfirmed}
                            onChange={(e) => setBeneficiaryConfirmed(e.target.checked)}
                          />
                          <span>
                            I confirm <strong>{beneficiaryPhone || "this number"}</strong> is correct.
                          </span>
                        </label>
                      </div>
                    </div>
                    <div className="form-field-group">
                      <StorefrontPlanGrid
                        plans={plans}
                        selectedPlanId={selectedPlanId}
                        onPlanSelect={handlePlanSelect}
                        networkLogo={networkLogo || getNetworkLogo(networkName)}
                        networkName={networkName}
                      />
                    </div>
                  </>
                )}

                {productType === "checker" && (
                  <div className="form-field-group">
                    <p className="form-field-group-title">Delivery details</p>
                    <div>
                      <label className="form-label" htmlFor="checkerPhoneInput">
                        Phone number (PIN will be sent here)
                      </label>
                      <input
                        id="checkerPhoneInput"
                        type="tel"
                        inputMode="numeric"
                        placeholder="0240000000"
                        className="form-input"
                        maxLength={10}
                        value={beneficiaryPhone}
                        onChange={(e) => setBeneficiaryPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                      />
                      <small className="form-hint">
                        Your WASSCE/BECE checker PIN and serial number will be sent to this number after payment.
                      </small>
                    </div>
                  </div>
                )}

                {productType === "afa" && (
                  <div className="form-field-group">
                    <p className="form-field-group-title">Registration details</p>
                    {basePrice > 0 && (
                      <div className="dialog-product-summary">
                        <div>
                          <p className="dialog-product-summary__label">AFA Registration</p>
                          <p className="dialog-product-summary__hint">
                            Complete the form below, then pay with Mobile Money.
                          </p>
                        </div>
                        <div className="dialog-product-summary__price" style={{ color: primaryColor }}>
                          GHS {basePrice.toFixed(2)}
                        </div>
                      </div>
                    )}
                    <div id="afaBundleFields" className="afa-form-section active">
                    <div>
                      <label className="form-label" htmlFor="afaFullName">
                        Full name
                      </label>
                      <input
                        id="afaFullName"
                        className="form-input"
                        value={afaName}
                        onChange={(e) => setAfaName(e.target.value)}
                        placeholder="Customer full name"
                      />
                    </div>
                    <div>
                      <label className="form-label" htmlFor="afaPhone">
                        Contact number
                      </label>
                      <div className="afa-phone-row">
                        <span className="afa-phone-prefix" aria-hidden>
                          +233
                        </span>
                        <input
                          id="afaPhone"
                          type="tel"
                          inputMode="numeric"
                          className="form-input"
                          value={afaPhone}
                          onChange={(e) => setAfaPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                          placeholder="24 000 0000"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="form-label">Region</label>
                      <Select value={afaRegion} onValueChange={setAfaRegion}>
                        <SelectTrigger className="form-select h-auto min-h-[40px]">
                          <SelectValue placeholder="Select region" />
                        </SelectTrigger>
                        <SelectContent className="z-[100000]" position="popper">
                          {GH_REGIONS.map((r) => (
                            <SelectItem key={r} value={r}>
                              {r}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="form-label" htmlFor="afaOccupation">
                        Occupation
                      </label>
                      <input
                        id="afaOccupation"
                        className="form-input form-input-readonly"
                        value={AFA_OCCUPATION}
                        readOnly
                        tabIndex={-1}
                        aria-readonly
                      />
                    </div>
                    <div>
                      <label className="form-label">Farm produce</label>
                      <Select value={afaFarmProduce} onValueChange={setAfaFarmProduce}>
                        <SelectTrigger className="form-select h-auto min-h-[40px]">
                          <SelectValue placeholder="Select produce" />
                        </SelectTrigger>
                        <SelectContent className="z-[100000]" position="popper">
                          {FARM_PRODUCE.map((produce) => (
                            <SelectItem key={produce} value={produce}>
                              {produce}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="form-label">Card type</label>
                      <Select value={afaCardType} onValueChange={setAfaCardType}>
                        <SelectTrigger className="form-select h-auto min-h-[40px]">
                          <SelectValue placeholder="Select card type" />
                        </SelectTrigger>
                        <SelectContent className="z-[100000]" position="popper">
                          {CARD_TYPES.map((t) => (
                            <SelectItem key={t.value} value={t.value}>
                              {t.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="form-label" htmlFor="afaCardId">
                        ID number
                      </label>
                      <input
                        id="afaCardId"
                        className="form-input"
                        value={afaCardId}
                        onChange={(e) => setAfaCardId(e.target.value)}
                        placeholder="GHA-000000000-0"
                      />
                    </div>
                    </div>
                  </div>
                )}

                <div ref={paymentSectionRef} className="form-field-group" id="storefront-payment-section">
                  <p className="form-field-group-title">Payment</p>
                  <div>
                    <label className="form-label" htmlFor="paymentPhoneInput">
                      Mobile Money number
                    </label>
                    <input
                      ref={paymentPhoneRef}
                      id="paymentPhoneInput"
                      type="tel"
                      inputMode="numeric"
                      placeholder="Your MoMo number"
                      className="form-input"
                      maxLength={10}
                      value={paymentPhone}
                      onChange={(e) => setPaymentPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                    />
                    <small className="form-hint">
                      {isPaystack
                        ? "A 6-digit OTP may be sent to this number to approve payment."
                        : "Your mobile money network will be auto-detected from your number."}
                    </small>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div id="paymentStep2" className="payment-step active">
              {requiresOtp ? (
                <div className="otp-container">
                  <div className="otp-back-row">
                    <button type="button" className="btn-text-back" onClick={() => setStep(1)}>
                      <ArrowLeft className="h-4 w-4" /> Edit order details
                    </button>
                  </div>
                  <div className="otp-visual">
                    <div className="otp-icon-wrapper">
                      <Smartphone className="h-6 w-6" style={{ color: primaryColor }} />
                    </div>
                    <h3>Enter OTP code</h3>
                    <p className="otp-step-subtitle">We sent a 6-digit code to your MoMo number.</p>
                  </div>
                  <div className="otp-inputs" aria-label="OTP digits">
                    {otpDigits.map((digit, index) => (
                      <input
                        key={index}
                        type="text"
                        inputMode="numeric"
                        autoComplete={index === 0 ? "one-time-code" : "off"}
                        maxLength={6}
                        aria-label={`OTP digit ${index + 1}`}
                        className={`otp-input${digit ? " filled" : ""}`}
                        data-index={index}
                        value={digit}
                        onChange={(e) => handleOtpChange(index, e.target.value)}
                        onPaste={index === 0 ? handleOtpPaste : undefined}
                        onKeyDown={(e) => {
                          if (e.key === "Backspace" && !otpDigits[index] && index > 0) {
                            document.querySelector<HTMLInputElement>(`.otp-input[data-index="${index - 1}"]`)?.focus();
                          }
                        }}
                      />
                    ))}
                  </div>
                  <div className="otp-actions">
                    <button
                      type="button"
                      className={`btn-primary btn-large${isSubmittingOtp ? " loading" : ""}`}
                      disabled={isSubmittingOtp || otpValue.length < 4}
                      onClick={() => onSubmitOtp(otpValue)}
                    >
                      <CheckCircle className="h-[18px] w-[18px]" />
                      <span className="btn-label">Verify & pay</span>
                      <div className="btn-spinner" />
                    </button>
                  </div>
                </div>
              ) : paymentStatus === "polling" ? (
                <div className="otp-container">
                  <div className="otp-back-row">
                    <button type="button" className="btn-text-back" onClick={onCancelPayment}>
                      <ArrowLeft className="h-4 w-4" /> Cancel payment
                    </button>
                  </div>
                  <div className="otp-visual">
                    <Loader2 className="h-8 w-8 animate-spin mx-auto mb-2" style={{ color: primaryColor }} />
                    <h3>Approve payment on your phone</h3>
                    <p className="otp-step-subtitle">
                      {paymentPromptMessage ||
                        "A payment prompt has been sent to your mobile money number."}
                    </p>
                    <p className="otp-step-subtitle">Checking payment status... {pollProgress}%</p>
                  </div>
                  <div style={{ height: 8, background: "#e2e8f0", borderRadius: 999, overflow: "hidden" }}>
                    <div
                      style={{
                        height: "100%",
                        width: `${pollProgress}%`,
                        background: primaryColor,
                        transition: "width 0.3s",
                      }}
                    />
                  </div>
                  <p className="otp-step-subtitle" style={{ textAlign: "left" }}>
                    Please check your phone to approve the transaction. If you don&apos;t receive a prompt, dial *170#, select Wallet (7), then My Approvals (3).
                  </p>
                  <button type="button" className="dialog-cancel-link" onClick={onCancelPayment}>
                    Cancel payment
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {step === 1 && (
          <div className="dialog-footer" id="dialogFooterStep1">
            <div className={`price-card price-card--footer${basePrice > 0 ? " has-price" : ""}`}>
              <div className="price-label">Total price</div>
              <div className="price-value">
                {basePrice > 0 ? (
                  <>
                    <span className="price-amount" style={{ color: primaryColor }}>
                      {totalPrice.toFixed(2)}
                    </span>
                    <span className="price-currency">GHS</span>
                  </>
                ) : productType === "checker" ? (
                  <span className="price-amount is-placeholder">Enter your phone</span>
                ) : (
                  <span className="price-amount is-placeholder">Select a package</span>
                )}
              </div>
              {isPaystack && feePercentage > 0 && basePrice > 0 && (
                <p className="form-hint" style={{ marginTop: 4 }}>
                  Includes {feePercentage}% processing fee
                </p>
              )}
            </div>
            <button
              type="button"
              id="sendOtpBtn"
              className={`btn-primary btn-large${isProcessing ? " loading" : ""}`}
              disabled={!canContinue || isProcessing}
              onClick={() =>
                onContinue({
                  planId: selectedPlanId,
                  beneficiaryPhone,
                  paymentPhone,
                  afaName,
                  afaCardId,
                  afaFarmProduce,
                  afaRegion,
                  afaCardType,
                  afaPhone,
                })
              }
            >
              <Send className="h-[18px] w-[18px]" />
              <span className="btn-label">Continue to payment</span>
              <div className="btn-spinner" />
            </button>
            <button type="button" className="dialog-cancel-link" onClick={onClose}>
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

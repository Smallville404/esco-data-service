import React, { useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Upload, FileText, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import * as XLSX from "xlsx";
import { toast } from "@/hooks/use-toast";
import {
  BulkOrder,
  DataPlanWithNetwork,
  MismatchWarning,
  validatePhone,
  detectNetwork,
  isNetworkCompatible,
} from "./types";
import { normalizePhoneNumber } from "@/components/orders";

interface Network {
  id: string;
  name: string;
  is_active: boolean;
}

interface BulkProcessorProps {
  bulkText: string;
  onBulkTextChange: (text: string) => void;
  selectedNetwork: string;
  selectedNetworkTab: string;
  networks: Network[] | undefined;
  allDataPlans: DataPlanWithNetwork[] | undefined;
  validOrdersCount: number;
  getPrice: (planId: string) => number;
  onOrdersAdd: (orders: BulkOrder[]) => void;
  onMismatchWarning: (warnings: MismatchWarning[], orders: BulkOrder[]) => void;
}

export function BulkTextProcessor({
  bulkText,
  onBulkTextChange,
  selectedNetwork,
  selectedNetworkTab,
  networks,
  allDataPlans,
  validOrdersCount,
  getPrice,
  onOrdersAdd,
  onMismatchWarning,
}: BulkProcessorProps) {
  const findPlanBySize = useCallback(
    (sizeGb: number, networkId: string) => {
      return allDataPlans?.find(
        (p) => p.size_gb === sizeGb && p.network_id === networkId
      );
    },
    [allDataPlans]
  );

  const parseBulkText = useCallback(() => {
    if (!bulkText.trim() || !selectedNetwork || !allDataPlans) return;

    const lines = bulkText.trim().split("\n");
    const newOrders: BulkOrder[] = [];
    const warnings: MismatchWarning[] = [];

    lines.forEach((line, index) => {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 2) return;

      const rawPhone = parts[0];
      const sizeStr = parts[1];
      const sizeGb = parseFloat(sizeStr);
      
      // Normalize phone number to always start with 0
      const phone = normalizePhoneNumber(rawPhone);

      const order: BulkOrder = {
        id: `bulk-${Date.now()}-${index}`,
        phoneNumber: phone,
        sizeGb,
        price: 0,
        planId: "",
        networkId: selectedNetwork,
        status: "pending",
      };

      if (!validatePhone(phone)) {
        order.status = "invalid";
        order.error = "Invalid phone number";
        newOrders.push(order);
        return;
      }

      const detectedNetwork = detectNetwork(phone);
      const selectedNetworkName = networks
        ?.find((n) => n.id === selectedNetwork)
        ?.name.toLowerCase();
      if (
        detectedNetwork &&
        !isNetworkCompatible(detectedNetwork, selectedNetworkTab, selectedNetworkName)
      ) {
        warnings.push({
          phone,
          detected: detectedNetwork.toUpperCase(),
          target: (selectedNetworkName || selectedNetworkTab).toUpperCase(),
        });
      }

      const plan = findPlanBySize(sizeGb, selectedNetwork);
      if (!plan) {
        order.status = "invalid";
        order.error = `No ${sizeGb}GB plan available`;
        newOrders.push(order);
        return;
      }

      order.planId = plan.id;
      order.price = getPrice(plan.id);
      order.status = "valid";
      newOrders.push(order);
    });

    if (warnings.length > 0) {
      onMismatchWarning(warnings, newOrders);
    } else {
      onOrdersAdd(newOrders);
      onBulkTextChange("");
    }
  }, [
    bulkText,
    selectedNetwork,
    selectedNetworkTab,
    allDataPlans,
    networks,
    findPlanBySize,
    getPrice,
    onOrdersAdd,
    onMismatchWarning,
    onBulkTextChange,
  ]);

  const lineCount = bulkText.trim().length
    ? bulkText.trim().split(/\n+/).filter((l) => l.trim()).length
    : 0;

  return (
    <div className="bulk-uploader-sneat rounded-xl border border-[#e6e9ef] bg-white p-3 sm:p-4 space-y-3 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-800">Bulk uploader</p>
          <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
            One order per line:{" "}
            <code className="rounded bg-[#f8f9fb] px-1 py-0.5 font-mono text-[11px] text-slate-700">
              0244123456 1
            </code>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <div className="bulk-uploader-stat" title="Lines in the text area">
            <FileText className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden />
            <span className="bulk-uploader-stat-label">Lines</span>
            <span className="bulk-uploader-stat-value">{lineCount}</span>
          </div>
          <div className="bulk-uploader-stat" title="Valid items in cart">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" aria-hidden />
            <span className="bulk-uploader-stat-label">In cart</span>
            <span className="bulk-uploader-stat-value">{validOrdersCount}</span>
          </div>
        </div>
      </div>

      <Textarea
        placeholder={"0244123456 1\n0244987654 2"}
        value={bulkText}
        onChange={(e) => onBulkTextChange(e.target.value)}
        className="min-h-[120px] sm:min-h-[140px] resize-y rounded-lg border-[#e6e9ef] bg-[#f8f9fb] text-sm text-slate-800 placeholder:text-slate-400 focus-visible:border-[#f97316] focus-visible:ring-1 focus-visible:ring-[#f97316]/30 disabled:opacity-50"
        disabled={!selectedNetwork}
        spellCheck={false}
      />

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3 pt-0.5 border-t border-[#edf0f5] sm:border-0 sm:pt-0">
        <p className="text-[11px] sm:text-xs text-slate-500 leading-snug">
          Separate phone and size with a space. Invalid rows are flagged after you add.
        </p>
        <Button
          onClick={parseBulkText}
          disabled={!bulkText.trim() || !selectedNetwork}
          className="h-9 w-full sm:w-auto shrink-0 bg-[#f97316] hover:bg-[#5b5df0] text-white text-sm font-semibold"
        >
          <Plus className="h-4 w-4 mr-1.5" />
          Add to cart
        </Button>
      </div>
    </div>
  );
}

interface ExcelUploaderProps {
  selectedNetwork: string;
  selectedNetworkTab: string;
  networks: Network[] | undefined;
  allDataPlans: DataPlanWithNetwork[] | undefined;
  validOrdersCount?: number;
  getPrice: (planId: string) => number;
  onOrdersAdd: (orders: BulkOrder[]) => void;
  onMismatchWarning: (warnings: MismatchWarning[], orders: BulkOrder[]) => void;
}

export function ExcelUploader({
  selectedNetwork,
  selectedNetworkTab,
  networks,
  allDataPlans,
  validOrdersCount = 0,
  getPrice,
  onOrdersAdd,
  onMismatchWarning,
}: ExcelUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const findPlanBySize = useCallback(
    (sizeGb: number, networkId: string) => {
      return allDataPlans?.find(
        (p) => p.size_gb === sizeGb && p.network_id === networkId
      );
    },
    [allDataPlans]
  );

  const handleExcelUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file || !selectedNetwork || !allDataPlans) return;

      const reader = new FileReader();
      reader.onload = (evt) => {
        const data = evt.target?.result;
        const workbook = XLSX.read(data, { type: "binary" });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as string[][];

        const newOrders: BulkOrder[] = [];
        const warnings: MismatchWarning[] = [];

        rows.forEach((row, index) => {
          if (index === 0) return;

          const rawPhone = String(row[0] || "").trim();
          const sizeStr = String(row[1] || "").trim();
          const sizeGb = parseFloat(sizeStr);

          if (!rawPhone || isNaN(sizeGb)) return;
          
          // Normalize phone number to always start with 0
          const phone = normalizePhoneNumber(rawPhone);

          const order: BulkOrder = {
            id: `excel-${Date.now()}-${index}`,
            phoneNumber: phone,
            sizeGb,
            price: 0,
            planId: "",
            networkId: selectedNetwork,
            status: "pending",
          };

          if (!validatePhone(phone)) {
            order.status = "invalid";
            order.error = "Invalid phone number";
            newOrders.push(order);
            return;
          }

          const detectedNetwork = detectNetwork(phone);
          const selectedNetworkName = networks
            ?.find((n) => n.id === selectedNetwork)
            ?.name.toLowerCase();
          if (
            detectedNetwork &&
            !isNetworkCompatible(
              detectedNetwork,
              selectedNetworkTab,
              selectedNetworkName
            )
          ) {
            warnings.push({
              phone,
              detected: detectedNetwork.toUpperCase(),
              target: (selectedNetworkName || selectedNetworkTab).toUpperCase(),
            });
          }

          const plan = findPlanBySize(sizeGb, selectedNetwork);
          if (!plan) {
            order.status = "invalid";
            order.error = `No ${sizeGb}GB plan available`;
            newOrders.push(order);
            return;
          }

          order.planId = plan.id;
          order.price = getPrice(plan.id);
          order.status = "valid";
          newOrders.push(order);
        });

        if (warnings.length > 0) {
          onMismatchWarning(warnings, newOrders);
        } else {
          onOrdersAdd(newOrders);
          toast({
            title: "Excel Imported",
            description: `${newOrders.length} orders loaded from spreadsheet`,
          });
        }
      };
      reader.readAsBinaryString(file);
      e.target.value = "";
    },
    [
      selectedNetwork,
      selectedNetworkTab,
      allDataPlans,
      networks,
      findPlanBySize,
      getPrice,
      onOrdersAdd,
      onMismatchWarning,
    ]
  );

  return (
    <div className="bulk-uploader-sneat space-y-3">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleExcelUpload}
        className="absolute h-px w-px opacity-0 overflow-hidden"
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 rounded-xl border border-[#e6e9ef] bg-white p-3 sm:p-4 shadow-sm">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-800">Excel import</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Column A: phone · Column B: size (GB)
          </p>
        </div>
        <div className="bulk-uploader-stat" title="Valid items in cart">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" aria-hidden />
          <span className="bulk-uploader-stat-label">In cart</span>
          <span className="bulk-uploader-stat-value">{validOrdersCount}</span>
        </div>
      </div>

      <div
        onClick={() => selectedNetwork && fileInputRef.current?.click()}
        className={cn(
          "rounded-xl border-2 border-dashed p-6 sm:p-8 text-center cursor-pointer transition-colors",
          selectedNetwork
            ? "border-[#c9cdd6] bg-[#f8f9fb] hover:border-[#f97316]/50 hover:bg-[#eef0ff]/40"
            : "border-[#e6e9ef] bg-[#f8f9fb] cursor-not-allowed opacity-60"
        )}
      >
        <Upload className="h-8 w-8 sm:h-9 sm:w-9 text-[#f97316]/60 mx-auto mb-2" />
        <p className="text-sm font-semibold text-slate-800">Upload spreadsheet</p>
        <p className="text-xs text-slate-500 mt-1">
          {selectedNetwork
            ? "Click to browse · .xlsx, .xls, .csv"
            : "Select a network first"}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-3 h-8 text-xs border-[#e6e9ef] text-slate-700"
          asChild
        >
          <a href="/sample-bulk-orders.xlsx" download onClick={(e) => e.stopPropagation()}>
            Download sample
          </a>
        </Button>
      </div>
    </div>
  );
}

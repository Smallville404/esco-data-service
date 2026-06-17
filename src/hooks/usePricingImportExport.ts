import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import * as XLSX from "xlsx";
import { ADMIN_PRICING_TIERS } from "@/lib/constants";

// All 8 pricing tiers from constants
const ALL_TIERS = ADMIN_PRICING_TIERS.map(t => t.value);

export interface PricingRow {
  network: string;
  size_gb: number;
  [key: string]: string | number | boolean | undefined;
}

export type ImportMode = "overwrite" | "update_existing";

export interface NetworkOption {
  id: string;
  name: string;
}

export const usePricingImportExport = () => {
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [networks, setNetworks] = useState<NetworkOption[]>([]);
  const [isLoadingNetworks, setIsLoadingNetworks] = useState(false);

  const fetchNetworks = async () => {
    setIsLoadingNetworks(true);
    try {
      const { data, error } = await supabase
        .from("networks")
        .select("id, name")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      setNetworks(data || []);
    } catch (error) {
      console.error("Failed to fetch networks:", error);
    } finally {
      setIsLoadingNetworks(false);
    }
  };

  const fetchPricingData = async (selectedNetworkId?: string): Promise<PricingRow[]> => {
    // Fetch networks
    let networksQuery = supabase
      .from("networks")
      .select("id, name")
      .order("name");
    
    if (selectedNetworkId) {
      networksQuery = networksQuery.eq("id", selectedNetworkId);
    }
    
    const { data: networksData, error: networkError } = await networksQuery;
    if (networkError) throw networkError;

    // Fetch data plans - filter by network if selected
    let dataPlansQuery = supabase
      .from("data_plans")
      .select("id, network_id, size_gb, base_price, networks(id, name)")
      .order("size_gb");
    
    if (selectedNetworkId) {
      dataPlansQuery = dataPlansQuery.eq("network_id", selectedNetworkId);
    }
    
    const { data: dataPlans, error: planError } = await dataPlansQuery;
    if (planError) throw planError;

    // Fetch tier pricing
    const { data: tierPricing, error: tierError } = await supabase
      .from("data_plan_tier_pricing")
      .select("*");
    if (tierError) throw tierError;

    // Build pricing rows
    const rows: PricingRow[] = [];

    for (const plan of dataPlans || []) {
      const networkName = (plan.networks as any)?.name || "Unknown";
      const row: PricingRow = {
        network: networkName,
        size_gb: plan.size_gb,
      };

      for (const tier of ALL_TIERS) {
        const tierData = tierPricing?.find(
          (tp) => tp.plan_id === plan.id && tp.pricing_tier === tier
        );
        row[tier] = tierData?.price ?? plan.base_price;
        row[`${tier}_out_of_stock`] = tierData?.is_out_of_stock ?? false;
      }

      rows.push(row);
    }

    return rows;
  };

  const exportToExcel = async (selectedNetworkId?: string) => {
    setIsExporting(true);
    try {
      const data = await fetchPricingData(selectedNetworkId);
      const networkName = selectedNetworkId 
        ? networks.find(n => n.id === selectedNetworkId)?.name || "selected"
        : "all";
      
      // Format data for export - dynamically build columns for all tiers
      const exportData = data.map((row) => {
        const exportRow: Record<string, any> = {
          Network: row.network,
          "Size (GB)": row.size_gb,
        };
        
        // Add price and stock columns for each tier
        for (const tierObj of ADMIN_PRICING_TIERS) {
          const tierLabel = tierObj.label;
          const tierValue = tierObj.value;
          exportRow[`${tierLabel} Price`] = row[tierValue];
          exportRow[`${tierLabel} Out of Stock`] = row[`${tierValue}_out_of_stock`] ? "Yes" : "No";
        }
        
        return exportRow;
      });

      const worksheet = XLSX.utils.json_to_sheet(exportData);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Data Pricing");

      // Auto-size columns
      const colWidths = Object.keys(exportData[0] || {}).map((key) => ({
        wch: Math.max(key.length, 15),
      }));
      worksheet["!cols"] = colWidths;

      const filename = `data-pricing-${networkName.toLowerCase().replace(/\s+/g, '-')}-${new Date().toISOString().split("T")[0]}.xlsx`;
      XLSX.writeFile(workbook, filename);

      toast({ title: "Export successful", description: `Exported ${data.length} plans to ${filename}` });
    } catch (error: any) {
      toast({
        title: "Export failed",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const exportToCSV = async (selectedNetworkId?: string) => {
    setIsExporting(true);
    try {
      const data = await fetchPricingData(selectedNetworkId);
      const networkName = selectedNetworkId 
        ? networks.find(n => n.id === selectedNetworkId)?.name || "selected"
        : "all";

      // Format data for export - dynamically build columns for all tiers
      const exportData = data.map((row) => {
        const exportRow: Record<string, any> = {
          Network: row.network,
          "Size (GB)": row.size_gb,
        };
        
        // Add price and stock columns for each tier
        for (const tierObj of ADMIN_PRICING_TIERS) {
          const tierLabel = tierObj.label;
          const tierValue = tierObj.value;
          exportRow[`${tierLabel} Price`] = row[tierValue];
          exportRow[`${tierLabel} Out of Stock`] = row[`${tierValue}_out_of_stock`] ? "Yes" : "No";
        }
        
        return exportRow;
      });

      const worksheet = XLSX.utils.json_to_sheet(exportData);
      const csv = XLSX.utils.sheet_to_csv(worksheet);

      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const link = document.createElement("a");
      const filename = `data-pricing-${networkName.toLowerCase().replace(/\s+/g, '-')}-${new Date().toISOString().split("T")[0]}.csv`;
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      link.click();

      toast({ title: "Export successful", description: `Exported ${data.length} plans to ${filename}` });
    } catch (error: any) {
      toast({
        title: "Export failed",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const parseImportFile = async (file: File): Promise<PricingRow[]> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target?.result as ArrayBuffer);
          const workbook = XLSX.read(data, { type: "array" });
          const sheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[sheetName];
          const jsonData = XLSX.utils.sheet_to_json(worksheet);

          const rows: PricingRow[] = jsonData.map((row: any) => {
            const parsedRow: PricingRow = {
              network: row["Network"] || row["network"],
              size_gb: parseFloat(row["Size (GB)"] || row["size_gb"]),
            };
            
            // Parse all tier prices and stock status
            for (const tierObj of ADMIN_PRICING_TIERS) {
              const tierLabel = tierObj.label;
              const tierValue = tierObj.value;
              
              // Try both label format and value format for price
              const priceValue = row[`${tierLabel} Price`] || row[tierValue];
              parsedRow[tierValue] = priceValue !== undefined ? parseFloat(priceValue) : undefined;
              
              // Try both label format and value format for stock
              const stockValue = row[`${tierLabel} Out of Stock`] || row[`${tierValue}_out_of_stock`] || "";
              parsedRow[`${tierValue}_out_of_stock`] = String(stockValue).toLowerCase() === "yes";
            }
            
            return parsedRow;
          });

          resolve(rows);
        } catch (error) {
          reject(error);
        }
      };
      reader.onerror = () => reject(new Error("Failed to read file"));
      reader.readAsArrayBuffer(file);
    });
  };

  const importPricing = async (file: File, mode: ImportMode, selectedNetworkId?: string, onComplete?: () => void) => {
    setIsImporting(true);
    try {
      const rows = await parseImportFile(file);

      if (rows.length === 0) {
        throw new Error("No valid data found in file");
      }

      // Fetch networks and data plans
      let networksQuery = supabase.from("networks").select("id, name");
      if (selectedNetworkId) {
        networksQuery = networksQuery.eq("id", selectedNetworkId);
      }
      const { data: networksData } = await networksQuery;
      
      let dataPlansQuery = supabase
        .from("data_plans")
        .select("id, network_id, size_gb, networks(id, name)");
      if (selectedNetworkId) {
        dataPlansQuery = dataPlansQuery.eq("network_id", selectedNetworkId);
      }
      const { data: dataPlans } = await dataPlansQuery;

      const updates: { plan_id: string; pricing_tier: string; price: number; is_out_of_stock: boolean }[] = [];
      let matchedCount = 0;
      let skippedCount = 0;

      for (const row of rows) {
        // Find matching network
        const network = networksData?.find(
          (n) => n.name.toLowerCase() === row.network.toLowerCase()
        );
        if (!network) {
          skippedCount++;
          continue;
        }

        // Find matching data plan
        const plan = dataPlans?.find(
          (p) =>
            p.network_id === network.id &&
            Math.abs(p.size_gb - row.size_gb) < 0.001
        );
        if (!plan) {
          skippedCount++;
          continue;
        }

        matchedCount++;

        // Process all tiers
        for (const tier of ALL_TIERS) {
          const price = row[tier];
          const isOutOfStock = row[`${tier}_out_of_stock`] as boolean;

          if (price !== undefined && typeof price === 'number' && !isNaN(price)) {
            updates.push({
              plan_id: plan.id,
              pricing_tier: tier,
              price,
              is_out_of_stock: isOutOfStock ?? false,
            });
          }
        }
      }

      if (updates.length === 0) {
        throw new Error("No matching plans found to update");
      }

      // Perform upserts
      for (const update of updates) {
        const { error } = await supabase
          .from("data_plan_tier_pricing")
          .upsert(update, { onConflict: "plan_id,pricing_tier" });
        if (error) throw error;
      }

      toast({
        title: "Import successful",
        description: `Updated ${matchedCount} plans (${skippedCount} skipped)`,
      });

      onComplete?.();
    } catch (error: any) {
      toast({
        title: "Import failed",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setIsImporting(false);
    }
  };

  return {
    isExporting,
    isImporting,
    networks,
    isLoadingNetworks,
    fetchNetworks,
    exportToExcel,
    exportToCSV,
    importPricing,
  };
};

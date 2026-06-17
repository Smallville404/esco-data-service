import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { Upload, Download, FileSpreadsheet, Users, UserX, Loader2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import * as XLSX from "xlsx";

type ComparisonResult = {
  totalUploaded: number;
  registered: string[];
  unregistered: string[];
};

const normalizePhone = (phone: string): string => {
  const digits = phone.replace(/\D/g, "");
  const last9 = digits.slice(-9);
  return `0${last9}`;
};

export default function PhoneNumberComparison() {
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState("");
  const [result, setResult] = useState<ComparisonResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      setFile(f);
      setResult(null);
    }
    e.target.value = "";
  };

  const fetchAllPhoneNumbers = async (): Promise<Set<string>> => {
    const allPhones = new Set<string>();
    const batchSize = 1000;
    let from = 0;
    let hasMore = true;

    while (hasMore) {
      const { data, error } = await supabase
        .from("profiles")
        .select("phone_number")
        .not("phone_number", "is", null)
        .range(from, from + batchSize - 1);

      if (error) throw error;

      if (data) {
        data.forEach((row) => {
          if (row.phone_number) {
            allPhones.add(normalizePhone(row.phone_number));
          }
        });
      }

      hasMore = (data?.length ?? 0) === batchSize;
      from += batchSize;
    }

    return allPhones;
  };

  const parseExcelPhones = (fileData: ArrayBuffer): string[] => {
    const workbook = XLSX.read(fileData, { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });

    const phones: string[] = [];
    for (const row of rows) {
      for (const cell of row) {
        if (cell == null) continue;
        const val = String(cell).trim();
        const digits = val.replace(/\D/g, "");
        // Accept anything that looks like a phone number (9-15 digits)
        if (digits.length >= 9 && digits.length <= 15) {
          phones.push(val);
        }
      }
    }
    return phones;
  };

  const handleCompare = async () => {
    if (!file) return;
    setIsProcessing(true);
    setProgress(10);
    setStatusText("Reading Excel file...");

    try {
      const buffer = await file.arrayBuffer();
      const uploadedPhones = parseExcelPhones(buffer);

      if (uploadedPhones.length === 0) {
        toast.error("No valid phone numbers found in the file.");
        setIsProcessing(false);
        return;
      }

      setProgress(30);
      setStatusText(`Found ${uploadedPhones.toLocaleString()} phone numbers. Fetching registered users...`);

      const registeredSet = await fetchAllPhoneNumbers();

      setProgress(70);
      setStatusText("Comparing numbers...");

      const registered: string[] = [];
      const unregistered: string[] = [];

      // Deduplicate uploaded phones
      const seen = new Set<string>();
      for (const phone of uploadedPhones) {
        const normalized = normalizePhone(phone);
        if (seen.has(normalized)) continue;
        seen.add(normalized);

        if (registeredSet.has(normalized)) {
          registered.push(phone);
        } else {
          unregistered.push(phone);
        }
      }

      setProgress(100);
      setStatusText("Comparison complete!");
      setResult({
        totalUploaded: seen.size,
        registered,
        unregistered,
      });

      toast.success(`Comparison complete! ${unregistered.length.toLocaleString()} unregistered numbers found.`);
    } catch (err: any) {
      console.error("Comparison error:", err);
      toast.error(err.message || "Failed to process file.");
    } finally {
      setIsProcessing(false);
    }
  };

  const downloadUnregistered = () => {
    if (!result) return;
    const csvContent = "Phone Number\n" + result.unregistered.join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "unregistered_numbers.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("CSV file downloaded!");
  };

  const downloadRegistered = () => {
    if (!result) return;
    const ws = XLSX.utils.aoa_to_sheet([
      ["Phone Number"],
      ...result.registered.map((p) => [p]),
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Registered");
    XLSX.writeFile(wb, "registered_numbers.xlsx");
    toast.success("File downloaded!");
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold text-foreground">Phone Number Comparison</h1>
        <p className="text-muted-foreground">
          Upload an Excel file with phone numbers and find out which ones are not registered in the system.
        </p>
      </div>

      {/* Upload Card */}
      <Card className="glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5" />
            Upload Contacts
          </CardTitle>
          <CardDescription>
            Upload an Excel (.xlsx, .xls) or CSV file containing phone numbers. All columns will be scanned for valid phone numbers.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileSelect}
            className="hidden"
          />

          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-border rounded-xl p-8 text-center cursor-pointer hover:border-primary/50 hover:bg-muted/30 transition-all"
          >
            <FileSpreadsheet className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
            {file ? (
              <div>
                <p className="font-medium text-foreground">{file.name}</p>
                <p className="text-sm text-muted-foreground mt-1">
                  {(file.size / 1024 / 1024).toFixed(2)} MB — Click to change
                </p>
              </div>
            ) : (
              <div>
                <p className="font-medium text-foreground">Click to select file</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Supports .xlsx, .xls, .csv files
                </p>
              </div>
            )}
          </div>

          {isProcessing && (
            <div className="space-y-2">
              <Progress value={progress} className="h-2" />
              <p className="text-sm text-muted-foreground">{statusText}</p>
            </div>
          )}

          <Button
            onClick={handleCompare}
            disabled={!file || isProcessing}
            className="w-full"
            variant="glow"
          >
            {isProcessing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Processing...
              </>
            ) : (
              <>
                <Users className="h-4 w-4" />
                Compare Numbers
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {/* Results */}
      {result && (
        <div className="space-y-4">
          {/* Summary Cards */}
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
            <Card className="glass">
              <CardContent className="pt-6">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                    <FileSpreadsheet className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-foreground">{result.totalUploaded.toLocaleString()}</p>
                    <p className="text-sm text-muted-foreground">Total Unique Numbers</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="glass">
              <CardContent className="pt-6">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-success/10 flex items-center justify-center">
                    <CheckCircle2 className="h-5 w-5 text-success" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-foreground">{result.registered.length.toLocaleString()}</p>
                    <p className="text-sm text-muted-foreground">Registered</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="glass">
              <CardContent className="pt-6">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-destructive/10 flex items-center justify-center">
                    <UserX className="h-5 w-5 text-destructive" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-foreground">{result.unregistered.length.toLocaleString()}</p>
                    <p className="text-sm text-muted-foreground">Not Registered</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Download Buttons */}
          <Card className="glass">
            <CardContent className="pt-6 flex flex-col sm:flex-row gap-3">
              <Button
                onClick={downloadUnregistered}
                variant="default"
                className="flex-1"
                disabled={result.unregistered.length === 0}
              >
                <Download className="h-4 w-4" />
                Download Unregistered ({result.unregistered.length.toLocaleString()})
              </Button>
              <Button
                onClick={downloadRegistered}
                variant="outline"
                className="flex-1"
                disabled={result.registered.length === 0}
              >
                <Download className="h-4 w-4" />
                Download Registered ({result.registered.length.toLocaleString()})
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

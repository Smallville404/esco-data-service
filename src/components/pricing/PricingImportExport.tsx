import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  DropdownMenuPortal,
} from "@/components/ui/dropdown-menu";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Download,
  Upload,
  FileSpreadsheet,
  FileText,
  Loader2,
  AlertTriangle,
  ChevronDown,
} from "lucide-react";
import { usePricingImportExport, ImportMode } from "@/hooks/usePricingImportExport";

interface PricingImportExportProps {
  onImportComplete?: () => void;
}

export const PricingImportExport = ({ onImportComplete }: PricingImportExportProps) => {
  const { 
    isExporting, 
    isImporting, 
    networks, 
    isLoadingNetworks, 
    fetchNetworks, 
    exportToExcel, 
    exportToCSV, 
    importPricing 
  } = usePricingImportExport();
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [importMode, setImportMode] = useState<ImportMode>("update_existing");
  const [selectedNetworkId, setSelectedNetworkId] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchNetworks();
  }, []);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setIsImportDialogOpen(true);
    }
    // Reset input to allow same file selection
    e.target.value = "";
  };

  const handleImport = async () => {
    if (!selectedFile) return;

    await importPricing(selectedFile, importMode, selectedNetworkId || undefined, () => {
      setIsImportDialogOpen(false);
      setSelectedFile(null);
      setSelectedNetworkId("");
      onImportComplete?.();
    });
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  const handleExportExcel = (networkId?: string) => {
    exportToExcel(networkId || undefined);
  };

  const handleExportCSV = (networkId?: string) => {
    exportToCSV(networkId || undefined);
  };

  return (
    <>
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleFileSelect}
        className="hidden"
      />

      {/* Export/Import Dropdown */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" disabled={isExporting || isImporting}>
            {isExporting || isImporting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Processing...
              </>
            ) : (
              <>
                <FileSpreadsheet className="h-4 w-4" />
                Import/Export
                <ChevronDown className="h-4 w-4 ml-1" />
              </>
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {/* Excel Export */}
          <DropdownMenuSub>
            <DropdownMenuSubTrigger disabled={isExporting}>
              <Download className="h-4 w-4 mr-2" />
              Export as Excel
              <Badge variant="secondary" className="ml-auto text-xs">.xlsx</Badge>
            </DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent>
                <DropdownMenuItem onClick={() => handleExportExcel()}>
                  All Networks
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {networks.map((network) => (
                  <DropdownMenuItem key={network.id} onClick={() => handleExportExcel(network.id)}>
                    {network.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
          
          {/* CSV Export */}
          <DropdownMenuSub>
            <DropdownMenuSubTrigger disabled={isExporting}>
              <FileText className="h-4 w-4 mr-2" />
              Export as CSV
              <Badge variant="secondary" className="ml-auto text-xs">.csv</Badge>
            </DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent>
                <DropdownMenuItem onClick={() => handleExportCSV()}>
                  All Networks
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {networks.map((network) => (
                  <DropdownMenuItem key={network.id} onClick={() => handleExportCSV(network.id)}>
                    {network.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
          
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={triggerFileInput} disabled={isImporting}>
            <Upload className="h-4 w-4 mr-2" />
            Import Pricing
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Import Options Dialog */}
      <Dialog open={isImportDialogOpen} onOpenChange={setIsImportDialogOpen}>
        <DialogContent className="glass sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Upload className="h-5 w-5" />
              Import Pricing Data
            </DialogTitle>
            <DialogDescription>
              Choose how to handle the imported pricing data.
            </DialogDescription>
          </DialogHeader>

          {selectedFile && (
            <div className="rounded-lg border border-border bg-muted/30 p-3 flex items-center gap-3">
              <FileSpreadsheet className="h-8 w-8 text-primary" />
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{selectedFile.name}</p>
                <p className="text-sm text-muted-foreground">
                  {(selectedFile.size / 1024).toFixed(1)} KB
                </p>
              </div>
            </div>
          )}

          {/* Network Filter */}
          <div className="space-y-2">
            <Label>Target Network (optional)</Label>
            <Select value={selectedNetworkId} onValueChange={setSelectedNetworkId}>
              <SelectTrigger>
                <SelectValue placeholder="All Networks" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Networks</SelectItem>
                {networks.map((network) => (
                  <SelectItem key={network.id} value={network.id}>
                    {network.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Filter import to only update prices for a specific network
            </p>
          </div>

          <RadioGroup
            value={importMode}
            onValueChange={(value) => setImportMode(value as ImportMode)}
            className="space-y-3"
          >
            <div className="flex items-start space-x-3 rounded-lg border border-border p-3 cursor-pointer hover:bg-muted/30 transition-colors">
              <RadioGroupItem value="update_existing" id="update_existing" className="mt-0.5" />
              <Label htmlFor="update_existing" className="cursor-pointer flex-1">
                <span className="font-medium">Update existing only</span>
                <p className="text-sm text-muted-foreground mt-1">
                  Only update prices for plans that already exist. New plans in the file will be skipped.
                </p>
              </Label>
            </div>
            <div className="flex items-start space-x-3 rounded-lg border border-border p-3 cursor-pointer hover:bg-muted/30 transition-colors">
              <RadioGroupItem value="overwrite" id="overwrite" className="mt-0.5" />
              <Label htmlFor="overwrite" className="cursor-pointer flex-1">
                <span className="font-medium">Overwrite all</span>
                <p className="text-sm text-muted-foreground mt-1">
                  Replace all matching tier prices with values from the import file.
                </p>
              </Label>
            </div>
          </RadioGroup>

          <div className="flex items-start gap-2 p-3 rounded-lg bg-warning/10 border border-warning/30">
            <AlertTriangle className="h-5 w-5 text-warning shrink-0 mt-0.5" />
            <p className="text-sm text-warning">
              This action will modify pricing data. Please review your file before proceeding.
            </p>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setIsImportDialogOpen(false);
                setSelectedFile(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="glow"
              onClick={handleImport}
              disabled={isImporting || !selectedFile}
            >
              {isImporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Importing...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  Import
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

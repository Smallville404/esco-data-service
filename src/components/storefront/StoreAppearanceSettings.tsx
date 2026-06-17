import { useState, useRef, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import {
  Palette,
  ImageIcon,
  Upload,
  Loader2,
  Save,
  Eye,
  Trash2,
  Store,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import StoreThemeSelector from "./StoreThemeSelector";
import { storeThemes, getThemeById, StoreTheme } from "@/lib/storeThemes";
interface StoreAppearanceSettingsProps {
  storeData: {
    store_logo_url?: string | null;
    store_primary_color?: string | null;
    store_accent_color?: string | null;
    store_description?: string | null;
    store_name?: string | null;
    store_theme_preset?: string | null;
  } | null;
}

export default function StoreAppearanceSettings({ storeData }: StoreAppearanceSettingsProps) {
  const { user, refreshProfile } = useAuth();
  const queryClient = useQueryClient();
  
  const [logoUrl, setLogoUrl] = useState(storeData?.store_logo_url || "");
  const [primaryColor, setPrimaryColor] = useState(storeData?.store_primary_color || "#FBBF24");
  const [accentColor, setAccentColor] = useState(storeData?.store_accent_color || "#1F2937");
  const [description, setDescription] = useState(storeData?.store_description || "Get the best data deals. Fast, reliable, and available 24/7");
  const [selectedThemeId, setSelectedThemeId] = useState(storeData?.store_theme_preset || "gold_rush");
  const [colorMode, setColorMode] = useState<"preset" | "custom">("preset");
  
  const [uploadingLogo, setUploadingLogo] = useState(false);
  
  const logoInputRef = useRef<HTMLInputElement>(null);

  const hasInitialized = useRef(false);

  // Sync state with storeData only on initial load
  useEffect(() => {
    if (storeData && !hasInitialized.current) {
      hasInitialized.current = true;
      setLogoUrl(storeData.store_logo_url || "");
      setPrimaryColor(storeData.store_primary_color || "#FBBF24");
      setAccentColor(storeData.store_accent_color || "#1F2937");
      setDescription(storeData.store_description || "Get the best data deals. Fast, reliable, and available 24/7");
      setSelectedThemeId(storeData.store_theme_preset || "gold_rush");
      setColorMode(storeData.store_theme_preset ? "preset" : "custom");
    }
  }, [storeData]);

  const uploadFile = async (file: File) => {
    if (!user?.id) return null;
    
    const fileExt = file.name.split(".").pop();
    const fileName = `${user.id}/logo-${Date.now()}.${fileExt}`;
    
    const { error: uploadError } = await supabase.storage
      .from("storefront-assets")
      .upload(fileName, file, { upsert: true });
      
    if (uploadError) throw uploadError;
    
    const { data: urlData } = supabase.storage
      .from("storefront-assets")
      .getPublicUrl(fileName);
      
    return urlData.publicUrl;
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    if (!file.type.startsWith("image/")) {
      toast({ title: "Please select an image file", variant: "destructive" });
      return;
    }
    
    if (file.size > 2 * 1024 * 1024) {
      toast({ title: "Image must be less than 2MB", variant: "destructive" });
      return;
    }
    
    setUploadingLogo(true);
    try {
      const url = await uploadFile(file);
      if (url) setLogoUrl(url);
      toast({ title: "Logo uploaded successfully" });
    } catch (error: any) {
      toast({ title: "Upload failed", description: error.message, variant: "destructive" });
    } finally {
      setUploadingLogo(false);
    }
  };

  const updateAppearanceMutation = useMutation({
    mutationFn: async () => {
      const activeTheme = colorMode === "preset" ? getThemeById(selectedThemeId) : null;
      const finalPrimary = activeTheme ? activeTheme.primary : primaryColor;
      const finalAccent = activeTheme ? activeTheme.accent : accentColor;
      
      const { error } = await supabase
        .from("profiles")
        .update({
          store_logo_url: logoUrl || null,
          store_primary_color: finalPrimary,
          store_accent_color: finalAccent,
          store_description: description || null,
          store_theme_preset: colorMode === "preset" ? selectedThemeId : null,
        })
        .eq("id", user?.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast({ title: "Appearance settings saved!" });
      await refreshProfile();
      queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (error: any) => {
      toast({ title: "Error saving", description: error.message, variant: "destructive" });
    },
  });

  const handleThemeSelect = (theme: StoreTheme) => {
    setSelectedThemeId(theme.id);
    setPrimaryColor(theme.primary);
    setAccentColor(theme.accent);
  };

  const displayPrimary = colorMode === "preset" && getThemeById(selectedThemeId) 
    ? getThemeById(selectedThemeId)!.primary 
    : primaryColor;
  const displayAccent = colorMode === "preset" && getThemeById(selectedThemeId) 
    ? getThemeById(selectedThemeId)!.accent 
    : accentColor;

  return (
    <div className="sneat-storefront-appearance">
      <div className="sneat-storefront-grid">
        <section className="sneat-storefront-card">
          <div className="sneat-storefront-card-head">
            <span className="sneat-storefront-card-icon" aria-hidden>
              <ImageIcon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h5>Store Logo</h5>
              <p>Upload your store logo and description</p>
            </div>
          </div>
          <div className="sneat-storefront-card-body space-y-6">
          {/* Logo Upload */}
          <div className="space-y-3">
            <Label className="text-[0.875rem] font-medium text-[#566a7f]">Store Logo</Label>
            <div className="flex items-center gap-4">
              <div 
                className="relative h-20 w-20 rounded-xl border-2 border-dashed border-border bg-muted/50 flex items-center justify-center overflow-hidden cursor-pointer hover:border-primary transition-colors"
                onClick={() => logoInputRef.current?.click()}
              >
                {uploadingLogo ? (
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                ) : logoUrl ? (
                  <img src={logoUrl} alt="Store Logo" className="h-full w-full object-cover" />
                ) : (
                  <Store className="h-8 w-8 text-muted-foreground" />
                )}
              </div>
              <div className="flex-1 space-y-2">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="sr-only"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => logoInputRef.current?.click()}
                  disabled={uploadingLogo}
                >
                  <Upload className="h-4 w-4 mr-2" />
                  Upload Logo
                </Button>
                {logoUrl && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive"
                    onClick={() => setLogoUrl("")}
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    Remove
                  </Button>
                )}
                <p className="text-xs text-muted-foreground">Recommended: 200x200px, max 2MB</p>
              </div>
            </div>
          </div>

          {/* Store Description */}
          <div className="space-y-2">
            <Label htmlFor="store-description" className="text-[0.875rem] font-medium text-[#566a7f]">
              Store Description
            </Label>
            <Textarea
              id="store-description"
              placeholder="Get the best data deals. Fast, reliable, and available 24/7"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="sneat-storefront-input min-h-[5.5rem] resize-y"
            />
            <p className="text-xs text-muted-foreground">
              This will appear on your storefront header
            </p>
          </div>
          </div>
        </section>

        <section className="sneat-storefront-card">
          <div className="sneat-storefront-card-head">
            <span className="sneat-storefront-card-icon" aria-hidden>
              <Palette className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h5>Colors & Theme</h5>
              <p>Choose a preset theme or create custom colors</p>
            </div>
          </div>
          <div className="sneat-storefront-card-body space-y-6">
          <Tabs value={colorMode} onValueChange={(v) => setColorMode(v as "preset" | "custom")}>
            <TabsList className="professional-tabs grid w-full grid-cols-2">
              <TabsTrigger value="preset" className="gap-2">
                <Sparkles className="h-4 w-4 shrink-0" />
                Theme Presets
              </TabsTrigger>
              <TabsTrigger value="custom" className="gap-2">
                <Palette className="h-4 w-4 shrink-0" />
                Custom Colors
              </TabsTrigger>
            </TabsList>
            
            <TabsContent value="preset" className="mt-4">
              <div className="max-h-80 overflow-y-auto pr-2">
                <StoreThemeSelector 
                  selectedThemeId={selectedThemeId} 
                  onSelectTheme={handleThemeSelect} 
                />
              </div>
            </TabsContent>
            
            <TabsContent value="custom" className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="primary-color" className="text-sm text-muted-foreground">
                    Primary Color
                  </Label>
                  <div className="flex gap-2">
                    <div 
                      className="h-10 w-10 rounded-lg border cursor-pointer"
                      style={{ backgroundColor: primaryColor }}
                      onClick={() => document.getElementById("primary-color-input")?.click()}
                    />
                    <Input
                      id="primary-color"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      placeholder="#FBBF24"
                      className="flex-1"
                    />
                    <input
                      id="primary-color-input"
                      type="color"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="sr-only"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="accent-color" className="text-sm text-muted-foreground">
                    Accent Color
                  </Label>
                  <div className="flex gap-2">
                    <div 
                      className="h-10 w-10 rounded-lg border cursor-pointer"
                      style={{ backgroundColor: accentColor }}
                      onClick={() => document.getElementById("accent-color-input")?.click()}
                    />
                    <Input
                      id="accent-color"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      placeholder="#1F2937"
                      className="sneat-storefront-input flex-1"
                    />
                    <input
                      id="accent-color-input"
                      type="color"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      className="sr-only"
                    />
                  </div>
                </div>
              </div>
            </TabsContent>
          </Tabs>

          {/* Live Preview */}
          <div className="space-y-3">
            <Label className="flex items-center gap-2">
              <Eye className="h-4 w-4" />
              Live Preview
            </Label>
            <div 
              className="rounded-xl p-4 border"
              style={{ backgroundColor: displayAccent }}
            >
              <div className="flex items-center gap-3 mb-3">
                {logoUrl ? (
                  <img src={logoUrl} alt="Preview" className="h-10 w-10 rounded-lg object-cover" />
                ) : (
                  <div 
                    className="h-10 w-10 rounded-lg flex items-center justify-center"
                    style={{ backgroundColor: displayPrimary }}
                  >
                    <Store className="h-5 w-5 text-white" />
                  </div>
                )}
                <div>
                  <h3 className="font-bold text-white">
                    {storeData?.store_name || "Your Store Name"}
                  </h3>
                  <p className="text-xs text-white/70">@your-store</p>
                </div>
              </div>
              <button
                className="w-full py-2 rounded-lg font-medium text-sm"
                style={{ 
                  backgroundColor: displayPrimary,
                  color: displayAccent
                }}
              >
                Shop Now
              </button>
            </div>
          </div>

          {/* Save Button */}
          <Button
            className="sneat-storefront-btn-primary"
            onClick={() => updateAppearanceMutation.mutate()}
            disabled={updateAppearanceMutation.isPending}
          >
            {updateAppearanceMutation.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            Save Appearance
          </Button>
          </div>
        </section>
      </div>
    </div>
  );
}

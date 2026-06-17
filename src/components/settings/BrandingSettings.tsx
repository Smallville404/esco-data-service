import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Building2, Upload, Users, Phone, Palette, Type, BadgeCheck, Mail, Sparkles } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { BrandingPreview } from "./BrandingPreview";
import { storeThemes, getThemeById, StoreTheme } from "@/lib/storeThemes";
import { cn } from "@/lib/utils";



export function BrandingSettings() {
  // File input refs for mobile compatibility
  const logoInputRef = useRef<HTMLInputElement>(null);
  const darkLogoInputRef = useRef<HTMLInputElement>(null);
  const faviconInputRef = useRef<HTMLInputElement>(null);
  const emailLogoInputRef = useRef<HTMLInputElement>(null);
  const { user, profile } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isFaviconUploading, setIsFaviconUploading] = useState(false);
  const [isEmailLogoUploading, setIsEmailLogoUploading] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [businessSlug, setBusinessSlug] = useState("");
  const [businessLogo, setBusinessLogo] = useState<string | null>(null);
  const [businessLogoDark, setBusinessLogoDark] = useState<string | null>(null);
  const [faviconUrl, setFaviconUrl] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#111827");
  const [secondaryColor, setSecondaryColor] = useState("#f59e0b");
  const [brandFont, setBrandFont] = useState("Inter");
  const [emailSenderName, setEmailSenderName] = useState("");
  const [emailSenderLogo, setEmailSenderLogo] = useState("");
  const [poweredByEnabled, setPoweredByEnabled] = useState(true);
  const [welcomeMessage, setWelcomeMessage] = useState("");
  const [supportEmail, setSupportEmail] = useState("");

  useEffect(() => {
    const fetchBranding = async () => {
      if (!user?.id) return;

      const { data, error } = await supabase
        .from("profiles")
        .select("business_name, business_slug, business_logo_url, business_logo_dark_url, business_favicon_url, brand_primary_color, brand_secondary_color, brand_font_family, email_sender_name, email_sender_logo_url, powered_by_enabled, welcome_message, support_email")
        .eq("id", user.id)
        .single();

      if (!error && data) {
        setBusinessName(data.business_name || "");
        setBusinessSlug(data.business_slug || "");
        setBusinessLogo(data.business_logo_url);
        setBusinessLogoDark(data.business_logo_dark_url);
        setFaviconUrl(data.business_favicon_url || "");
        setPrimaryColor(data.brand_primary_color || "#111827");
        setSecondaryColor(data.brand_secondary_color || "#f59e0b");
        setBrandFont(data.brand_font_family || "Inter");
        setEmailSenderName(data.email_sender_name || "");
        setEmailSenderLogo(data.email_sender_logo_url || "");
        setPoweredByEnabled(data.powered_by_enabled ?? true);
        setWelcomeMessage(data.welcome_message || "");
        setSupportEmail(data.support_email || "");
      }
      setIsLoading(false);
    };

    fetchBranding();
  }, [user?.id]);

  const generateSlug = (name: string) => {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .trim();
  };

  const handleBusinessNameChange = (value: string) => {
    setBusinessName(value);
    // Auto-generate slug if not manually set
    if (!businessSlug || businessSlug === generateSlug(businessName)) {
      setBusinessSlug(generateSlug(value));
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;

    // Validate file
    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast.error("Image must be less than 2MB");
      return;
    }

    const isValidDimensions = await new Promise<boolean>((resolve) => {
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(img.width >= 200 && img.height >= 200);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(false);
      };
      img.src = objectUrl;
    });

    if (!isValidDimensions) {
      toast.error("Logo must be at least 200x200px");
      return;
    }

    setIsUploading(true);

    try {
      const fileExt = file.name.split(".").pop();
      const fileName = `${user.id}/business-logo.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from("avatars")
        .getPublicUrl(fileName);

      setBusinessLogo(publicUrl);
      toast.success("Logo uploaded successfully");
    } catch (error: any) {
      console.error("Upload error:", error);
      toast.error("Failed to upload logo");
    } finally {
      setIsUploading(false);
    }
  };

  const handleDarkLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast.error("Image must be less than 2MB");
      return;
    }

    setIsUploading(true);
    try {
      const fileExt = file.name.split(".").pop();
      const fileName = `${user.id}/business-logo-dark.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from("avatars")
        .getPublicUrl(fileName);

      setBusinessLogoDark(publicUrl);
      toast.success("Dark logo uploaded successfully");
    } catch (error: any) {
      console.error("Upload error:", error);
      toast.error("Failed to upload dark logo");
    } finally {
      setIsUploading(false);
    }
  };

  const handleFaviconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast.error("Image must be less than 2MB");
      return;
    }

    setIsFaviconUploading(true);
    try {
      const fileExt = file.name.split(".").pop();
      const fileName = `${user.id}/favicon.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from("avatars")
        .getPublicUrl(fileName);

      setFaviconUrl(publicUrl);
      toast.success("Favicon uploaded successfully");
    } catch (error: any) {
      console.error("Upload error:", error);
      toast.error("Failed to upload favicon");
    } finally {
      setIsFaviconUploading(false);
    }
  };

  const handleEmailLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast.error("Image must be less than 2MB");
      return;
    }

    setIsEmailLogoUploading(true);
    try {
      const fileExt = file.name.split(".").pop();
      const fileName = `${user.id}/email-sender-logo.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from("avatars")
        .getPublicUrl(fileName);

      setEmailSenderLogo(publicUrl);
      toast.success("Email sender logo uploaded successfully");
    } catch (error: any) {
      console.error("Upload error:", error);
      toast.error("Failed to upload email logo");
    } finally {
      setIsEmailLogoUploading(false);
    }
  };

  const handleSave = async () => {
    if (!user?.id) return;

    if (!businessName.trim()) {
      toast.error("Business name is required");
      return;
    }

    if (!businessSlug.trim()) {
      toast.error("URL slug is required");
      return;
    }

    // Validate slug format
    if (!/^[a-z0-9-]+$/.test(businessSlug)) {
      toast.error("URL slug can only contain lowercase letters, numbers, and hyphens");
      return;
    }

    setIsSaving(true);

    try {
      const { data: existingName } = await supabase
        .from("profiles")
        .select("id")
        .ilike("business_name", businessName.trim())
        .neq("id", user.id)
        .maybeSingle();

      if (existingName) {
        toast.error("This business name is already in use. Please choose another.");
        setIsSaving(false);
        return;
      }

      // Check if slug is unique (excluding current user)
      const { data: existing } = await supabase
        .from("profiles")
        .select("id")
        .eq("business_slug", businessSlug)
        .neq("id", user.id)
        .single();

      if (existing) {
        toast.error("This URL slug is already taken. Please choose another.");
        setIsSaving(false);
        return;
      }

      const { error } = await supabase
        .from("profiles")
        .update({
          business_name: businessName.trim(),
          business_slug: businessSlug.toLowerCase().trim(),
          business_logo_url: businessLogo,
          business_logo_dark_url: businessLogoDark,
          business_favicon_url: faviconUrl.trim() || null,
          brand_primary_color: primaryColor || null,
          brand_secondary_color: secondaryColor || null,
          brand_font_family: brandFont.trim() || null,
          email_sender_name: emailSenderName.trim() || null,
          email_sender_logo_url: emailSenderLogo.trim() || null,
          powered_by_enabled: poweredByEnabled,
          welcome_message: welcomeMessage.trim() || null,
          support_email: supportEmail.trim() || null,
        })
        .eq("id", user.id);

      if (error) throw error;

      toast.success("Branding settings saved successfully");
    } catch (error: any) {
      console.error("Save error:", error);
      toast.error(error.message || "Failed to save branding settings");
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <Spinner />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5" />
            Business Branding
          </CardTitle>
          <CardDescription>
            Customize how your business appears in emails and customer-facing surfaces.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Business Logo */}
          <div className="space-y-3">
            <Label>Business Logo</Label>
            <div className="flex items-center gap-4">
              <Avatar className="h-20 w-20">
                <AvatarImage src={businessLogo || undefined} alt="Business logo" />
                <AvatarFallback className="bg-primary/10">
                  <Building2 className="h-8 w-8 text-primary" />
                </AvatarFallback>
              </Avatar>
              <div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => logoInputRef.current?.click()}
                  disabled={isUploading}
                  className="gap-2"
                >
                  {isUploading ? <Spinner className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
                  Upload Logo
                </Button>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="absolute h-px w-px opacity-0 overflow-hidden"
                  disabled={isUploading}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Recommended: 200x200px, max 2MB
                </p>
              </div>
            </div>
          </div>

          {/* Dark Logo */}
          <div className="space-y-2">
            <Label>Dark Mode Logo</Label>
            <div className="flex items-center gap-4">
              <div className="h-12 w-12 rounded-xl border border-border bg-muted/20 flex items-center justify-center">
                {businessLogoDark ? (
                  <img src={businessLogoDark} alt="Dark logo preview" className="h-8 w-8 object-contain" />
                ) : (
                  <Building2 className="h-5 w-5 text-muted-foreground" />
                )}
              </div>
              <div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => darkLogoInputRef.current?.click()}
                  disabled={isUploading}
                  className="gap-2"
                >
                  {isUploading ? <Spinner className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
                  Upload Dark Logo
                </Button>
                <input
                  ref={darkLogoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleDarkLogoUpload}
                  className="absolute h-px w-px opacity-0 overflow-hidden"
                  disabled={isUploading}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Used on dark backgrounds. Provide a light logo for best contrast.
                </p>
              </div>
            </div>
          </div>

          {/* Favicon */}
          <div className="space-y-2">
            <Label>Favicon</Label>
            <div className="flex items-center gap-4">
              <div className="h-12 w-12 rounded-xl border border-border bg-muted/20 flex items-center justify-center">
                {faviconUrl ? (
                  <img src={faviconUrl} alt="Favicon preview" className="h-8 w-8 object-contain" />
                ) : (
                  <Building2 className="h-5 w-5 text-muted-foreground" />
                )}
              </div>
              <div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => faviconInputRef.current?.click()}
                  disabled={isFaviconUploading}
                  className="gap-2"
                >
                  {isFaviconUploading ? <Spinner className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
                  Upload Favicon
                </Button>
                <input
                  ref={faviconInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFaviconUpload}
                  className="absolute h-px w-px opacity-0 overflow-hidden"
                  disabled={isFaviconUploading}
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Recommended: 32x32 or 48x48 PNG.
                </p>
              </div>
            </div>
          </div>

          {/* Business Name */}
          <div className="space-y-2">
            <Label htmlFor="businessName">Business Name</Label>
            <Input
              id="businessName"
              placeholder="e.g., Kwame Data Services"
              value={businessName}
              onChange={(e) => handleBusinessNameChange(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              This name will be displayed to your agents instead of the platform name.
            </p>
          </div>

          {/* Brand Kit - Theme Colors */}
          <div className="space-y-4">
            <Label className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-primary" />
              Brand Colors
            </Label>
            <Tabs defaultValue="preset" className="w-full">
              <TabsList className="w-full">
                <TabsTrigger value="preset" className="flex-1 gap-2">
                  <Sparkles className="h-4 w-4" />
                  Theme Presets
                </TabsTrigger>
                <TabsTrigger value="custom" className="flex-1 gap-2">
                  <Palette className="h-4 w-4" />
                  Custom Colors
                </TabsTrigger>
              </TabsList>
              
              <TabsContent value="preset" className="mt-4">
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-2">
                  {storeThemes.map((theme) => (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => {
                        setPrimaryColor(theme.primary);
                        setSecondaryColor(theme.accent);
                      }}
                      className={cn(
                        "p-3 rounded-lg border-2 text-left transition-all hover:border-primary/50",
                        primaryColor === theme.primary && secondaryColor === theme.accent
                          ? "border-primary bg-primary/5"
                          : "border-border"
                      )}
                    >
                      <div className="flex gap-1.5 mb-2">
                        <div 
                          className="h-5 w-5 rounded-full border" 
                          style={{ backgroundColor: theme.primary }}
                        />
                        <div 
                          className="h-5 w-5 rounded-full border" 
                          style={{ backgroundColor: theme.accent }}
                        />
                      </div>
                      <p className="text-xs font-medium truncate">{theme.name}</p>
                    </button>
                  ))}
                </div>
              </TabsContent>
              
              <TabsContent value="custom" className="mt-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="primaryColor" className="text-sm text-muted-foreground">
                      Primary Color
                    </Label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="primaryColor"
                        type="color"
                        value={primaryColor}
                        onChange={(e) => setPrimaryColor(e.target.value)}
                        className="h-10 w-14 p-1"
                      />
                      <Input
                        value={primaryColor}
                        onChange={(e) => setPrimaryColor(e.target.value)}
                        placeholder="#111827"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="secondaryColor" className="text-sm text-muted-foreground">
                      Secondary Color
                    </Label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="secondaryColor"
                        type="color"
                        value={secondaryColor}
                        onChange={(e) => setSecondaryColor(e.target.value)}
                        className="h-10 w-14 p-1"
                      />
                      <Input
                        value={secondaryColor}
                        onChange={(e) => setSecondaryColor(e.target.value)}
                        placeholder="#f59e0b"
                      />
                    </div>
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          </div>

          <div className="space-y-2">
            <Label htmlFor="brandFont" className="flex items-center gap-2">
              <Type className="h-4 w-4 text-primary" />
              Brand Font Family
            </Label>
            <Input
              id="brandFont"
              placeholder="Inter, Manrope, Sora..."
              value={brandFont}
              onChange={(e) => setBrandFont(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="welcomeMessage" className="flex items-center gap-2">
              <BadgeCheck className="h-4 w-4 text-primary" />
              Welcome Message
            </Label>
            <Input
              id="welcomeMessage"
              placeholder="Welcome to our store"
              value={welcomeMessage}
              onChange={(e) => setWelcomeMessage(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="supportEmail" className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-primary" />
              Support Email
            </Label>
            <Input
              id="supportEmail"
              type="email"
              placeholder="support@yourbusiness.com"
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
            />
          </div>


          <Button type="button" onClick={handleSave} disabled={isSaving}>
            {isSaving ? <Spinner className="mr-2 h-4 w-4" /> : null}
            Save Branding
          </Button>
        </CardContent>
      </Card>

      {/* Live Branding Preview - Static Mockup */}
      <BrandingPreview
        businessName={businessName}
        businessLogo={businessLogo}
        businessSlug={businessSlug}
        faviconUrl={faviconUrl}
        primaryColor={primaryColor}
        secondaryColor={secondaryColor}
        welcomeMessage={welcomeMessage}
      />



    </div>
  );
}

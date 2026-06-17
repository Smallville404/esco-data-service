import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Globe, Monitor, Smartphone, Eye, Lock, Mail, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface BrandingPreviewProps {
  businessName: string;
  businessLogo: string | null;
  businessSlug: string;
  faviconUrl: string;
  primaryColor: string;
  secondaryColor: string;
  welcomeMessage: string;
}

export function BrandingPreview({
  businessName,
  businessLogo,
  businessSlug,
  faviconUrl,
  primaryColor,
  secondaryColor,
  welcomeMessage,
}: BrandingPreviewProps) {
  const [previewDevice, setPreviewDevice] = useState<"desktop" | "mobile">("desktop");

  const loginUrl = "yourapp.com/auth";
  const displayName = businessName || "Your Business";
  const displayLogo = businessLogo || faviconUrl;

  return (
    <Card className="border-dashed">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Eye className="h-5 w-5 text-primary" />
              Live Preview
            </CardTitle>
            <CardDescription>
              See how your branding will appear on sign-in and in the browser
            </CardDescription>
          </div>
          <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
            <Button
              variant={previewDevice === "desktop" ? "secondary" : "ghost"}
              size="sm"
              className="h-8 px-3"
              onClick={() => setPreviewDevice("desktop")}
            >
              <Monitor className="h-4 w-4" />
            </Button>
            <Button
              variant={previewDevice === "mobile" ? "secondary" : "ghost"}
              size="sm"
              className="h-8 px-3"
              onClick={() => setPreviewDevice("mobile")}
            >
              <Smartphone className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="login" className="space-y-4">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="login">Login Page</TabsTrigger>
            <TabsTrigger value="browser">Browser Tab</TabsTrigger>
          </TabsList>

          <TabsContent value="login" className="space-y-4">
            {/* Login Page Preview */}
            <div 
              className={cn(
                "mx-auto rounded-xl border shadow-lg overflow-hidden bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900",
                previewDevice === "desktop" ? "w-full max-w-2xl" : "w-full max-w-xs"
              )}
            >
              {/* Browser Chrome */}
              <div className="bg-slate-800 px-3 py-2 flex items-center gap-2">
                <div className="flex gap-1.5">
                  <div className="h-3 w-3 rounded-full bg-red-500" />
                  <div className="h-3 w-3 rounded-full bg-yellow-500" />
                  <div className="h-3 w-3 rounded-full bg-green-500" />
                </div>
                <div className="flex-1 flex items-center gap-2 bg-slate-700 rounded-md px-3 py-1 text-xs">
                  <Lock className="h-3 w-3 text-green-400" />
                  <span className="text-slate-300 truncate">{loginUrl}</span>
                </div>
              </div>

              {/* Page Content */}
              <div className={cn(
                "p-6 flex items-center justify-center min-h-[300px]",
                previewDevice === "mobile" ? "p-4" : "p-8"
              )}>
                <div className={cn(
                  "bg-white dark:bg-slate-800 rounded-2xl shadow-xl p-6 w-full",
                  previewDevice === "desktop" ? "max-w-sm" : "max-w-full"
                )}>
                  {/* Logo & Name */}
                  <div className="text-center mb-6">
                    {displayLogo ? (
                      <img 
                        src={displayLogo} 
                        alt={displayName} 
                        className="h-16 w-16 mx-auto rounded-xl object-cover mb-3"
                      />
                    ) : (
                      <div 
                        className="h-16 w-16 mx-auto rounded-xl flex items-center justify-center mb-3"
                        style={{ backgroundColor: primaryColor }}
                      >
                        <span className="text-white text-2xl font-bold">
                          {displayName.charAt(0).toUpperCase()}
                        </span>
                      </div>
                    )}
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                      {displayName}
                    </h2>
                    {welcomeMessage && (
                      <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                        {welcomeMessage}
                      </p>
                    )}
                  </div>

                  {/* Mock Form */}
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label className="text-xs text-slate-600 dark:text-slate-400">Email</Label>
                      <div className="flex items-center gap-2 border rounded-lg px-3 py-2 bg-slate-50 dark:bg-slate-700">
                        <Mail className="h-4 w-4 text-slate-400" />
                        <span className="text-sm text-slate-400">user@example.com</span>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs text-slate-600 dark:text-slate-400">Password</Label>
                      <div className="flex items-center gap-2 border rounded-lg px-3 py-2 bg-slate-50 dark:bg-slate-700">
                        <Lock className="h-4 w-4 text-slate-400" />
                        <span className="text-sm text-slate-400">••••••••</span>
                      </div>
                    </div>
                    <button
                      className="w-full py-2.5 rounded-lg text-white font-medium flex items-center justify-center gap-2"
                      style={{ backgroundColor: secondaryColor || primaryColor }}
                    >
                      Sign In
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Powered By */}
                  <p className="text-center text-xs text-slate-400 mt-4">
                    Powered by Rexamart
                  </p>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="browser" className="space-y-4">
            {/* Browser Tab Preview */}
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                This is how your site will appear in browser tabs and bookmarks.
              </p>

              {/* Tab Preview */}
              <div className="bg-slate-800 rounded-lg p-4">
                <div className="flex items-center gap-2 bg-slate-700 rounded-t-lg px-3 py-2 max-w-xs">
                  {faviconUrl ? (
                    <img src={faviconUrl} alt="Favicon" className="h-4 w-4 rounded object-cover" />
                  ) : displayLogo ? (
                    <img src={displayLogo} alt="Favicon" className="h-4 w-4 rounded object-cover" />
                  ) : (
                    <div 
                      className="h-4 w-4 rounded flex items-center justify-center text-white text-xs font-bold"
                      style={{ backgroundColor: primaryColor }}
                    >
                      {displayName.charAt(0)}
                    </div>
                  )}
                  <span className="text-sm text-white truncate">
                    {displayName} | Rexamart
                  </span>
                  <span className="text-slate-400 ml-auto">×</span>
                </div>
              </div>

              {/* Social Share Preview */}
              <div className="space-y-2">
                <p className="text-sm font-medium">Link Preview (Social Media)</p>
                <div className="border rounded-lg overflow-hidden max-w-md">
                  <div className="bg-slate-100 dark:bg-slate-800 h-32 flex items-center justify-center">
                    {displayLogo ? (
                      <img src={displayLogo} alt={displayName} className="h-16 w-16 rounded-xl object-cover" />
                    ) : (
                      <div 
                        className="h-16 w-16 rounded-xl flex items-center justify-center"
                        style={{ backgroundColor: primaryColor }}
                      >
                        <Globe className="h-8 w-8 text-white" />
                      </div>
                    )}
                  </div>
                  <div className="p-3 bg-white dark:bg-slate-900">
                    <p className="text-xs text-muted-foreground uppercase">{loginUrl}</p>
                    <p className="font-semibold text-foreground">{displayName}</p>
                    <p className="text-sm text-muted-foreground">
                      Join {displayName}'s team on Rexamart
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

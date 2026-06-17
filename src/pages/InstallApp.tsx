import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Smartphone, Download, Apple, MonitorSmartphone, Check, Share, MoreVertical } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function InstallApp() {
  const { profile } = useAuth();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    // Detect device type
    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));
    setIsAndroid(/android/.test(userAgent));

    // Check if already installed
    if (window.matchMedia("(display-mode: standalone)").matches) {
      setIsInstalled(true);
    }

    // Listen for the beforeinstallprompt event (Android/Chrome)
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);

    // Listen for app installed event
    window.addEventListener("appinstalled", () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    });

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;

    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;

    if (outcome === "accepted") {
      setIsInstalled(true);
    }
    setDeferredPrompt(null);
  };

  if (isInstalled) {
    return (
      <div className="container max-w-2xl mx-auto py-8 px-4">
        <Card className="glass border-success/30">
          <CardHeader className="text-center">
            <div className="mx-auto w-16 h-16 bg-success/10 rounded-full flex items-center justify-center mb-4">
              <Check className="h-8 w-8 text-success" />
            </div>
            <CardTitle className="text-2xl">App Already Installed!</CardTitle>
            <CardDescription>
              Rexamart is installed on your device. Enjoy the full app experience!
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="container max-w-2xl mx-auto py-8 px-4 space-y-6">
      <div className="text-center space-y-2">
        <h1 className="text-3xl font-bold">Install Rexamart</h1>
        <p className="text-muted-foreground">
          Get the full app experience on your device
        </p>
      </div>

      {/* Benefits */}
      <Card className="glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MonitorSmartphone className="h-5 w-5 text-primary" />
            Why Install?
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-3">
            {[
              "Faster access from your home screen",
              "Works offline for viewing orders",
              "Full-screen experience without browser UI",
              "Receive push notifications",
              "Seamless, app-like performance",
            ].map((benefit, idx) => (
              <li key={idx} className="flex items-center gap-3">
                <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center">
                  <Check className="h-3 w-3 text-primary" />
                </div>
                <span className="text-sm">{benefit}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {/* Android Install */}
      {(isAndroid || (!isIOS && !isAndroid)) && (
        <Card className="glass border-success/30">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Smartphone className="h-5 w-5 text-success" />
                Android
              </CardTitle>
              <Badge variant="secondary" className="bg-success/10 text-success">
                Recommended
              </Badge>
            </div>
            <CardDescription>
              Install directly from your browser
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {deferredPrompt ? (
              <Button
                onClick={handleInstallClick}
                className="w-full gap-2"
                size="lg"
              >
                <Download className="h-5 w-5" />
                Install Now
              </Button>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  If the install button doesn't appear, follow these steps:
                </p>
                <ol className="space-y-2 text-sm">
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-medium shrink-0">1</span>
                    <span>Tap the <MoreVertical className="inline h-4 w-4" /> menu button in Chrome</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-medium shrink-0">2</span>
                    <span>Select "Add to Home screen" or "Install app"</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-medium shrink-0">3</span>
                    <span>Tap "Install" to confirm</span>
                  </li>
                </ol>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* iOS Install */}
      {(isIOS || (!isIOS && !isAndroid)) && (
        <Card className="glass">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Apple className="h-5 w-5" />
              iPhone / iPad
            </CardTitle>
            <CardDescription>
              Add to your home screen using Safari
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3 text-sm">
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-medium shrink-0">1</span>
                <span>Open this page in <strong>Safari</strong> browser</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-medium shrink-0">2</span>
                <span>Tap the <Share className="inline h-4 w-4" /> Share button at the bottom</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-medium shrink-0">3</span>
                <span>Scroll down and tap "Add to Home Screen"</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-medium shrink-0">4</span>
                <span>Tap "Add" to confirm</span>
              </li>
            </ol>
          </CardContent>
        </Card>
      )}

      {/* User info */}
      <p className="text-center text-xs text-muted-foreground">
        Logged in as <strong>{profile?.full_name || profile?.email}</strong>
      </p>
    </div>
  );
}

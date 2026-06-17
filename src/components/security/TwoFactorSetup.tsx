import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import * as OTPAuth from "otpauth";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { Shield, Loader2, Copy, Check, AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function TwoFactorSetup() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [isSetupOpen, setIsSetupOpen] = useState(false);
  const [verificationCode, setVerificationCode] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [copiedBackup, setCopiedBackup] = useState(false);

  const { data: settings, isLoading } = useQuery({
    queryKey: ["2fa-settings", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_2fa_settings")
        .select("*")
        .eq("user_id", user?.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  const generateSecret = () => {
    const totp = new OTPAuth.TOTP({
      issuer: "Rexamart",
      label: user?.email || "user",
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(generateBase32Secret()),
    });
    setSecret(totp.secret.base32);
    
    // Generate backup codes
    const codes = Array.from({ length: 8 }, () => 
      Math.random().toString(36).substring(2, 8).toUpperCase()
    );
    setBackupCodes(codes);
    setIsSetupOpen(true);
  };

  const generateBase32Secret = () => {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let secret = "";
    for (let i = 0; i < 32; i++) {
      secret += chars[Math.floor(Math.random() * chars.length)];
    }
    return secret;
  };

  const enableMutation = useMutation({
    mutationFn: async () => {
      if (!secret) throw new Error("No secret generated");
      
      // Verify the code first
      const totp = new OTPAuth.TOTP({
        issuer: "Rexamart",
        label: user?.email || "user",
        algorithm: "SHA1",
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(secret),
      });
      
      const delta = totp.validate({ token: verificationCode, window: 1 });
      if (delta === null) {
        throw new Error("Invalid verification code");
      }

      // Hash backup codes before storing (via RPC function)
      const { data: hashedCodes, error: hashError } = await supabase.rpc("hash_backup_codes", {
        p_codes: backupCodes,
      });
      
      if (hashError) {
        console.error("Failed to hash backup codes:", hashError);
        throw new Error("Failed to secure backup codes");
      }

      const { error } = await supabase.from("user_2fa_settings").upsert({
        user_id: user?.id,
        is_enabled: true,
        secret: secret,
        backup_codes: hashedCodes,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "2FA Enabled", description: "Two-factor authentication is now active on your account." });
      queryClient.invalidateQueries({ queryKey: ["2fa-settings"] });
      setIsSetupOpen(false);
      setVerificationCode("");
      setSecret(null);
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const disableMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("user_2fa_settings")
        .update({ is_enabled: false, secret: null, backup_codes: null })
        .eq("user_id", user?.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "2FA Disabled", description: "Two-factor authentication has been disabled." });
      queryClient.invalidateQueries({ queryKey: ["2fa-settings"] });
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const copyBackupCodes = () => {
    navigator.clipboard.writeText(backupCodes.join("\n"));
    setCopiedBackup(true);
    setTimeout(() => setCopiedBackup(false), 2000);
    toast({ title: "Copied", description: "Backup codes copied to clipboard" });
  };

  const getOtpAuthUri = () => {
    if (!secret) return "";
    return `otpauth://totp/Rexamart:${user?.email}?secret=${secret}&issuer=Rexamart&algorithm=SHA1&digits=6&period=30`;
  };

  if (isLoading) {
    return (
      <Card className="glass">
        <CardContent className="pt-6 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Shield className="h-5 w-5" />
          Two-Factor Authentication
        </CardTitle>
        <CardDescription>
          Add an extra layer of security to your account
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {settings?.is_enabled ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-success bg-success/10 p-3 rounded-lg">
              <Check className="h-5 w-5" />
              <span className="font-medium">2FA is enabled</span>
            </div>
            <Button 
              variant="destructive" 
              onClick={() => disableMutation.mutate()}
              disabled={disableMutation.isPending}
            >
              {disableMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Disable 2FA
            </Button>
          </div>
        ) : (
          <Dialog open={isSetupOpen} onOpenChange={setIsSetupOpen}>
            <DialogTrigger asChild>
              <Button onClick={generateSecret}>
                <Shield className="h-4 w-4 mr-2" />
                Enable 2FA
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Setup Two-Factor Authentication</DialogTitle>
              </DialogHeader>
              <div className="space-y-6">
                {/* Step 1: Scan QR Code */}
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Scan this QR code with your authenticator app (Google Authenticator, Authy, etc.)
                  </p>
                  <div className="flex justify-center p-4 bg-white rounded-lg">
                    <QRCodeSVG value={getOtpAuthUri()} size={180} />
                  </div>
                  <div className="text-center">
                    <p className="text-xs text-muted-foreground mb-1">Or enter this code manually:</p>
                    <code className="text-xs bg-muted p-2 rounded block font-mono break-all">
                      {secret}
                    </code>
                  </div>
                </div>

                {/* Backup Codes */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-warning" />
                      Backup Codes
                    </Label>
                    <Button size="sm" variant="outline" onClick={copyBackupCodes}>
                      {copiedBackup ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Save these codes in a secure place. Each can be used once if you lose access to your authenticator.
                  </p>
                  <div className="grid grid-cols-2 gap-2 p-3 bg-muted/50 rounded-lg">
                    {backupCodes.map((code, i) => (
                      <code key={i} className="text-xs font-mono text-center">{code}</code>
                    ))}
                  </div>
                </div>

                {/* Verification */}
                <div className="space-y-2">
                  <Label htmlFor="verifyCode">Enter code from your app</Label>
                  <Input
                    id="verifyCode"
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    className="text-center text-2xl tracking-widest font-mono"
                    maxLength={6}
                  />
                </div>

                <Button 
                  className="w-full" 
                  onClick={() => enableMutation.mutate()}
                  disabled={verificationCode.length !== 6 || enableMutation.isPending}
                >
                  {enableMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                  Verify & Enable 2FA
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </CardContent>
    </Card>
  );
}

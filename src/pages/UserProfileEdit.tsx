import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { PageLoader } from "@/components/ui/spinner";
import { showErrorToast, showSuccessToast } from "@/lib/appToast";
import { assertPhoneNumberAvailable, isValidGhanaPhone, normalizeGhanaPhone } from "@/lib/phoneNumber";
import { ADMIN_PRICING_TIERS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { ArrowLeft, AlertTriangle, Loader2, Save, User } from "lucide-react";

export default function UserProfileEdit() {
  const { userId } = useParams<{ userId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { role } = useAuth();
  const isSuperAdmin = role === "super_admin";

  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");

  const { data: profile, isLoading } = useQuery({
    queryKey: ["user-profile-edit", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, full_name, phone_number, business_name, whatsapp_number, avatar_url, role, is_approved, pricing_tier, created_at")
        .eq("id", userId!)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!userId && isSuperAdmin,
  });

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.full_name || "");
    setPhoneNumber(profile.phone_number || "");
    setBusinessName(profile.business_name || "");
    setWhatsappNumber(profile.whatsapp_number || "");
  }, [profile]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error("Missing user");

      const normalizedPhone = phoneNumber.trim() ? normalizeGhanaPhone(phoneNumber) : null;
      const normalizedWhatsapp = whatsappNumber.trim() ? normalizeGhanaPhone(whatsappNumber) : null;

      if (normalizedPhone && !isValidGhanaPhone(phoneNumber)) {
        throw new Error("Enter a valid Ghana phone number.");
      }
      if (normalizedWhatsapp && !isValidGhanaPhone(whatsappNumber)) {
        throw new Error("Enter a valid WhatsApp number.");
      }
      if (normalizedPhone) {
        await assertPhoneNumberAvailable(supabase, normalizedPhone, userId);
      }

      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: fullName.trim() || null,
          phone_number: normalizedPhone,
          business_name: businessName.trim() || null,
          whatsapp_number: normalizedWhatsapp,
        })
        .eq("id", userId);

      if (error) throw error;
    },
    onSuccess: () => {
      showSuccessToast("Profile updated");
      queryClient.invalidateQueries({ queryKey: ["user-profile-edit", userId] });
      queryClient.invalidateQueries({ queryKey: ["all-admins"] });
      queryClient.invalidateQueries({ queryKey: ["all-super-admins"] });
    },
    onError: (error) => {
      showErrorToast(error, "Could not update profile");
    },
  });

  if (!isSuperAdmin) {
    return (
      <div className="wallet-sneat-page flex min-h-[400px] items-center justify-center">
        <div className="wallet-history-card max-w-md p-8 text-center">
          <AlertTriangle className="mx-auto mb-4 h-12 w-12 text-red-500" />
          <h2 className="text-xl font-extrabold text-[#233446]">Access Denied</h2>
          <p className="mt-2 text-sm text-[#697a8d]">Only Super Admins can edit user profiles.</p>
        </div>
      </div>
    );
  }

  if (isLoading) return <PageLoader variant="section" message="Loading profile" />;

  if (!profile) {
    return (
      <div className="wallet-sneat-page flex min-h-[400px] items-center justify-center">
        <div className="wallet-history-card max-w-md p-8 text-center">
          <User className="mx-auto mb-4 h-12 w-12 text-[#697a8d]" />
          <h2 className="text-xl font-extrabold text-[#233446]">User Not Found</h2>
          <Button className="mt-4" onClick={() => navigate("/user-management")}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to User Management
          </Button>
        </div>
      </div>
    );
  }

  const tierConfig =
    ADMIN_PRICING_TIERS.find((t) => t.value === profile.pricing_tier) ||
    ADMIN_PRICING_TIERS.find((t) => t.value === "customer");

  return (
    <div className="wallet-sneat-page user-management-page max-w-3xl">
      <div className="flex items-start gap-3">
        <Button
          variant="outline"
          size="icon"
          className="h-10 w-10 shrink-0 rounded-lg border-[#d9dee3]"
          onClick={() => navigate("/user-management")}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="wallet-page-title min-w-0">
          <h4>Edit Profile</h4>
          <p className="truncate">Update account details for {profile.email}</p>
        </div>
      </div>

      <div className="wallet-history-card p-5 sm:p-6 space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5 border-b border-[#e6e9ef] pb-5">
          <Avatar className="h-16 w-16 shrink-0">
            <AvatarImage src={profile.avatar_url || undefined} alt={profile.full_name || profile.email} />
            <AvatarFallback className="bg-gradient-to-br from-[#f97316] to-[#4f8cff] text-lg font-extrabold text-white">
              {(profile.full_name?.[0] || profile.email[0]).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate text-lg font-extrabold text-[#233446]">
              {profile.full_name || profile.email.split("@")[0]}
            </p>
            <p className="truncate text-sm text-[#697a8d]">{profile.email}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{profile.role === "admin" ? "User" : profile.role}</Badge>
              <Badge variant={profile.is_approved ? "default" : "secondary"}>
                {profile.is_approved ? "Active" : "Pending"}
              </Badge>
              {tierConfig && (
                <Badge className={cn("font-medium", tierConfig.color)}>{tierConfig.label}</Badge>
              )}
            </div>
          </div>
        </div>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="edit-email">Email</Label>
            <Input id="edit-email" value={profile.email} disabled className="bg-muted/50" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-name">Full Name</Label>
            <Input
              id="edit-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full name"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-phone">Phone Number</Label>
            <Input
              id="edit-phone"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="e.g. 0551234567"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-business">Business Name</Label>
            <Input
              id="edit-business"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Business name (optional)"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-whatsapp">WhatsApp Number</Label>
            <Input
              id="edit-whatsapp"
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value)}
              placeholder="WhatsApp number (optional)"
            />
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => navigate("/user-management")}>
              Cancel
            </Button>
            <Button type="submit" className="bg-[#f97316] hover:bg-[#ea580c]" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-2 h-4 w-4" />
              )}
              Save Changes
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

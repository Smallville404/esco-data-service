import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { MessageCircle } from "lucide-react";
import { toast } from "@/hooks/use-toast";

export function WhatsAppAdminSupport() {
  const { profile } = useAuth();

  // Fetch parent admin's WhatsApp number
  const { data: adminWhatsapp, isLoading } = useQuery({
    queryKey: ["admin-whatsapp", profile?.parent_id],
    queryFn: async () => {
      if (!profile?.parent_id) return null;
      
      const { data, error } = await supabase
        .from("profiles")
        .select("whatsapp_number, full_name")
        .eq("id", profile.parent_id)
        .maybeSingle();
      
      if (error) throw error;
      return data;
    },
    enabled: !!profile?.parent_id && profile?.role === "agent",
  });

  const openWhatsApp = () => {
    if (!adminWhatsapp?.whatsapp_number) {
      toast({
        title: "Not Available",
        description: "Your admin has not set up WhatsApp support yet.",
        variant: "destructive",
      });
      return;
    }

    // Clean phone number (remove spaces, dashes, etc.)
    const cleanNumber = adminWhatsapp.whatsapp_number.replace(/\D/g, "");
    const message = encodeURIComponent(
      `Hi ${adminWhatsapp.full_name || "Admin"},\n\nI need assistance with my account.\n\nFrom: ${profile?.full_name || "Agent"}`
    );
    
    window.open(`https://wa.me/${cleanNumber}?text=${message}`, "_blank");
  };

  // Only show for agents with a parent admin
  if (profile?.role !== "agent" || !profile?.parent_id) {
    return null;
  }

  return (
    <Button
      onClick={openWhatsApp}
      disabled={isLoading || !adminWhatsapp?.whatsapp_number}
      className="gap-2 bg-[#25D366] hover:bg-[#128C7E] text-white"
    >
      <MessageCircle className="h-4 w-4" />
      Contact Admin via WhatsApp
    </Button>
  );
}

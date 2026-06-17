import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";

export interface ProfileCompletionField {
  key: string;
  label: string;
  completed: boolean;
  required: boolean;
  category: "profile" | "branding";
}

export interface ProfileCompletionResult {
  percentage: number;
  completedCount: number;
  totalCount: number;
  fields: ProfileCompletionField[];
  isComplete: boolean;
  incompleteFields: ProfileCompletionField[];
}

export function useProfileCompletion(): ProfileCompletionResult & { isLoading: boolean } {
  const { user, profile, role } = useAuth();

  const { data: extendedProfile, isLoading } = useQuery({
    queryKey: ["profile-completion", user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select(`
          full_name, phone_number, avatar_url, whatsapp_number,
          business_name, business_slug, business_logo_url, business_favicon_url,
          brand_primary_color, brand_secondary_color, brand_font_family,
          email_sender_name, support_email, welcome_message, whatsapp_community_link
        `)
        .eq("id", user.id)
        .single();
      
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  const isAdmin = role === "admin";
  const isSuperAdmin = role === "super_admin";

  // Define required fields based on role
  const fields: ProfileCompletionField[] = [];

  // Profile fields (all users)
  fields.push({
    key: "full_name",
    label: "Full Name",
    completed: !!extendedProfile?.full_name,
    required: true,
    category: "profile",
  });

  fields.push({
    key: "phone_number",
    label: "Phone Number",
    completed: !!extendedProfile?.phone_number,
    required: true,
    category: "profile",
  });

  fields.push({
    key: "avatar_url",
    label: "Profile Picture",
    completed: !!extendedProfile?.avatar_url,
    required: false,
    category: "profile",
  });

  // Admin-specific branding fields
  if (isAdmin) {
    fields.push({
      key: "whatsapp_number",
      label: "WhatsApp Support Number",
      completed: !!extendedProfile?.whatsapp_number,
      required: true,
      category: "profile",
    });

    fields.push({
      key: "whatsapp_community_link",
      label: "WhatsApp Community Link",
      completed: !!extendedProfile?.whatsapp_community_link,
      required: false,
      category: "profile",
    });

    fields.push({
      key: "business_name",
      label: "Business Name",
      completed: !!extendedProfile?.business_name,
      required: false,
      category: "branding",
    });

    fields.push({
      key: "business_slug",
      label: "Business URL Slug",
      completed: !!extendedProfile?.business_slug,
      required: false,
      category: "branding",
    });

    fields.push({
      key: "business_logo_url",
      label: "Business Logo",
      completed: !!extendedProfile?.business_logo_url,
      required: false,
      category: "branding",
    });

    fields.push({
      key: "business_favicon_url",
      label: "Favicon",
      completed: !!extendedProfile?.business_favicon_url,
      required: false,
      category: "branding",
    });

    fields.push({
      key: "brand_primary_color",
      label: "Primary Brand Color",
      completed: !!extendedProfile?.brand_primary_color && extendedProfile.brand_primary_color !== "#111827",
      required: false,
      category: "branding",
    });

    fields.push({
      key: "support_email",
      label: "Support Email",
      completed: !!extendedProfile?.support_email,
      required: false,
      category: "branding",
    });

    fields.push({
      key: "welcome_message",
      label: "Welcome Message",
      completed: !!extendedProfile?.welcome_message,
      required: false,
      category: "branding",
    });
  }

  // Super admin doesn't need branding completion
  if (isSuperAdmin) {
    // Just basic profile fields are enough
  }

  const requiredFields = fields.filter(f => f.required);
  const completedRequired = requiredFields.filter(f => f.completed);
  const allFieldsCompleted = fields.filter(f => f.completed);
  
  const percentage = requiredFields.length > 0 
    ? Math.round((completedRequired.length / requiredFields.length) * 100) 
    : 100;

  const incompleteFields = fields.filter(f => f.required && !f.completed);

  return {
    percentage,
    completedCount: completedRequired.length,
    totalCount: requiredFields.length,
    fields,
    isComplete: percentage === 100,
    incompleteFields,
    isLoading,
  };
}

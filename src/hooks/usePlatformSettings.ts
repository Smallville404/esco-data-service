import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import type { Json } from "@/integrations/supabase/types";
import { PLATFORM_DEFAULTS_QUERY_KEY } from "@/lib/platformSettings";

interface PlatformSetting {
  id: string;
  key: string;
  value: Json;
  description: string;
  created_at: string;
  updated_at: string;
}

export function usePlatformSettings() {
  const queryClient = useQueryClient();

  const { data: settings, isLoading } = useQuery({
    queryKey: ["platform-settings-all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("platform_settings")
        .select("*")
        .order("key");
      if (error) throw error;
      return data as PlatformSetting[];
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ key, value, description }: { key: string; value: Json; description?: string }) => {
      const { error } = await supabase
        .from("platform_settings")
        .upsert(
          {
            key,
            value,
            description: description ?? null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "key" },
        );
      if (error) throw error;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["platform-settings-all"] });
      queryClient.invalidateQueries({ queryKey: PLATFORM_DEFAULTS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ["platform-settings", variables.key] });
      queryClient.invalidateQueries({ queryKey: ["momo-settings"] });
      queryClient.invalidateQueries({ queryKey: ["global-popup-settings"] });
      queryClient.invalidateQueries({ queryKey: ["platform-admin-settings"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-announcement-settings"] });
      toast({ title: "Setting updated", description: "Platform setting has been saved." });
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const getSetting = (key: string): unknown => {
    const setting = settings?.find((s) => s.key === key);
    return setting?.value;
  };

  const getBooleanSetting = (key: string): boolean => {
    const value = getSetting(key);
    return value === true || value === "true";
  };

  const getNumberSetting = (key: string): number => {
    const value = getSetting(key);
    return typeof value === "number" ? value : Number(value) || 0;
  };

  const getStringSetting = (key: string): string => {
    const value = getSetting(key);
    return typeof value === "string" ? value : String(value || "");
  };

  return {
    settings,
    isLoading,
    updateSetting: updateMutation.mutate,
    isUpdating: updateMutation.isPending,
    getSetting,
    getBooleanSetting,
    getNumberSetting,
    getStringSetting,
  };
}

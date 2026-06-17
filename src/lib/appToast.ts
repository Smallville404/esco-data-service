import { toast } from "@/hooks/use-toast";
import { getFriendlyErrorMessage } from "@/lib/errorMessages";

export function showErrorToast(error: unknown, title = "Could not complete") {
  toast({
    title,
    description: getFriendlyErrorMessage(error),
    variant: "destructive",
  });
}

export function showSuccessToast(title: string, description?: string) {
  toast({
    title,
    description,
    variant: "success",
  });
}

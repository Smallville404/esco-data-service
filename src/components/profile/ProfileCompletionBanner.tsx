import { useState } from "react";
import { Link } from "react-router-dom";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useProfileCompletion } from "@/hooks/useProfileCompletion";
import { useAuth } from "@/contexts/AuthContext";
import { AlertCircle, ArrowRight, X } from "lucide-react";

const BANNER_DISMISSED_KEY = "profile_completion_banner_dismissed";

export function ProfileCompletionBanner() {
  const { user } = useAuth();
  const { percentage, incompleteFields, isComplete, isLoading } = useProfileCompletion();
  const [isDismissed, setIsDismissed] = useState(() => {
    if (!user?.id) return false;
    const data = sessionStorage.getItem(BANNER_DISMISSED_KEY);
    if (data) {
      const { userId } = JSON.parse(data);
      return userId === user.id;
    }
    return false;
  });

  const handleDismiss = () => {
    sessionStorage.setItem(BANNER_DISMISSED_KEY, JSON.stringify({ userId: user?.id }));
    setIsDismissed(true);
  };

  if (isComplete || isLoading || isDismissed) return null;

  return (
    <Alert className="mb-4 border-warning/50 bg-warning/10">
      <AlertCircle className="h-4 w-4 text-warning" />
      <AlertDescription className="flex flex-col sm:flex-row items-start sm:items-center gap-3 w-full">
        <div className="flex-1 space-y-2">
          <p className="font-medium text-foreground">
            Complete your profile setup ({percentage}% done)
          </p>
          <Progress value={percentage} className="h-1.5 w-full max-w-xs" />
          <p className="text-sm text-muted-foreground">
            Missing: {incompleteFields.slice(0, 3).map(f => f.label).join(", ")}
            {incompleteFields.length > 3 && ` +${incompleteFields.length - 3} more`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild size="sm" variant="default">
            <Link to="/settings">
              Complete Now
              <ArrowRight className="h-4 w-4 ml-1" />
            </Link>
          </Button>
          <Button 
            size="sm" 
            variant="ghost" 
            onClick={handleDismiss}
            className="h-8 w-8 p-0"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}

import { useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { useProfileCompletion } from "@/hooks/useProfileCompletion";
import { useAuth } from "@/contexts/AuthContext";
import { CheckCircle, Circle, ArrowRight, User, X } from "lucide-react";
import { cn } from "@/lib/utils";

const DISMISSED_KEY = "profile_completion_dismissed";
const DISMISS_DURATION = 24 * 60 * 60 * 1000; // 24 hours

export function ProfileCompletionModal() {
  const [isOpen, setIsOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { percentage, incompleteFields, isComplete, isLoading, fields } = useProfileCompletion();
  
  const isOnSettingsPage = location.pathname === "/settings";

  useEffect(() => {
    if (isLoading || !user || isComplete || isOnSettingsPage) return;

    // Check if user dismissed the modal recently
    const dismissedData = localStorage.getItem(DISMISSED_KEY);
    if (dismissedData) {
      const { userId, timestamp } = JSON.parse(dismissedData);
      if (userId === user.id && Date.now() - timestamp < DISMISS_DURATION) {
        return;
      }
    }

    // Show modal after a short delay
    const timer = setTimeout(() => {
      setIsOpen(true);
    }, 1500);

    return () => clearTimeout(timer);
  }, [isLoading, user, isComplete]);

  const handleDismiss = () => {
    localStorage.setItem(DISMISSED_KEY, JSON.stringify({
      userId: user?.id,
      timestamp: Date.now(),
    }));
    setIsOpen(false);
  };

  const handleGoToSettings = (tab?: string) => {
    setIsOpen(false);
    if (tab) {
      navigate(`/settings?tab=${tab}`);
    } else {
      navigate("/settings");
    }
  };

  if (isComplete || isLoading) return null;

  const profileFields = fields.filter(f => f.category === "profile" && f.required);

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
              <User className="h-5 w-5 text-primary" />
            </div>
            Complete Your Profile
          </DialogTitle>
          <DialogDescription>
            Your profile is {percentage}% complete. Complete the required fields to unlock all features.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Progress */}
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Profile Completion</span>
              <span className="font-semibold text-primary">{percentage}%</span>
            </div>
            <Progress value={percentage} className="h-2" />
          </div>

          {/* Profile Fields */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">Profile Information</span>
            </div>
            <div className="space-y-2 pl-6">
              {profileFields.map((field) => (
                <div key={field.key} className="flex items-center gap-2">
                  {field.completed ? (
                    <CheckCircle className="h-4 w-4 text-success" />
                  ) : (
                    <Circle className="h-4 w-4 text-muted-foreground" />
                  )}
                  <span className={cn(
                    "text-sm",
                    field.completed ? "text-muted-foreground line-through" : "text-foreground"
                  )}>
                    {field.label}
                  </span>
                  {!field.completed && (
                    <Badge variant="secondary" className="text-xs">Required</Badge>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-2 pt-2">
            <Button 
              variant="outline" 
              onClick={handleDismiss}
              className="flex-1"
            >
              <X className="h-4 w-4 mr-2" />
              Remind Later
            </Button>
            <Button 
              onClick={() => handleGoToSettings("profile")}
              className="flex-1"
            >
              Complete Now
              <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

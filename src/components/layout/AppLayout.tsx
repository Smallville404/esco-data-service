import { useEffect, useState } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useBranding } from "@/contexts/BrandingContext";
import { supabase } from "@/integrations/supabase/client";
import { SidebarProvider, useSidebar } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { Moon, Sun, X } from "lucide-react";
import youtubeIcon from "@/assets/youtube-icon.png";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { NotificationCenter } from "@/components/notifications/NotificationCenter";
import { useDbNotifications } from "@/hooks/useDbNotifications";
import { useNotifications } from "@/hooks/useNotifications";
import { useSmsNotificationListener } from "@/hooks/useSmsNotifications";
import { AnimatedMenuButton } from "@/components/ui/animated-menu-button";
import { PageLoader } from "@/components/ui/spinner";
import { LiveChatWidget } from "@/components/chat/LiveChatWidget";
import { AIAssistantWidget } from "@/components/ai/AIAssistantWidget";
import { PendingApprovalScreen } from "./PendingApprovalScreen";
import { AvatarDropdown } from "./AvatarDropdown";
import { Skeleton } from "@/components/ui/skeleton";
import { BottomNav } from "./BottomNav";
import { useStorefrontSetupStatus, showStorefrontToastReminder } from "@/components/storefront/StorefrontSetupReminder";
import { GlobalAnnouncementPopup } from "@/components/notifications/GlobalAnnouncementPopup";

function LayoutContent() {
  // Sidebar context - must be first as this component is wrapped in SidebarProvider
  const sidebar = useSidebar();
  const { openMobile, setOpenMobile, isMobile } = sidebar;
  
  const { user, isLoading, isApproved, role, profile } = useAuth();
  const { isBrandingLoading } = useBranding();
  const navigate = useNavigate();
  const [isDark, setIsDark] = useState(false);
  const [showTutorialTooltip, setShowTutorialTooltip] = useState(() => {
    return sessionStorage.getItem("tutorial-tooltip-dismissed") !== "true";
  });

  const dismissTutorialTooltip = () => {
    setShowTutorialTooltip(false);
    sessionStorage.setItem("tutorial-tooltip-dismissed", "true");
  };
  
  // Storefront setup status for toast reminder
  const { isStorefrontSetup } = useStorefrontSetupStatus();
  
  // Database notifications (persistent)
  const { notifications: dbNotifications, unreadCount: dbUnreadCount, markAsRead: dbMarkAsRead, markAllAsRead: dbMarkAllAsRead } = useDbNotifications();
  // Real-time wallet/order notifications (ephemeral)
  const { notifications: realtimeNotifications, unreadCount: realtimeUnreadCount, markAsRead: rtMarkAsRead, markAllAsRead: rtMarkAllAsRead } = useNotifications();
  
  // SMS notification listener for low balance and commission alerts
  useSmsNotificationListener(user?.id);

  // Check if admin approval is required (query platform settings) - MUST be before any early returns
  const { data: adminApprovalSetting } = useQuery({
    queryKey: ["platform-settings", "admin_approval_required"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("platform_settings")
        .select("value")
        .eq("key", "admin_approval_required")
        .maybeSingle();
      if (error) return true; // Default to requiring approval if error
      return data?.value === true || data?.value === "true";
    },
    enabled: role === "admin",
  });

  // Agent approval check removed - single-role platform

  useEffect(() => {
    const isDarkMode = document.documentElement.classList.contains("dark");
    setIsDark(isDarkMode);
  }, []);

  const toggleTheme = () => {
    const newIsDark = !isDark;
    setIsDark(newIsDark);
    document.documentElement.classList.toggle("dark", newIsDark);
  };

  useEffect(() => {
    if (!isLoading && !user) {
      navigate("/auth");
    }
  }, [user, isLoading, navigate]);

  // Show storefront setup toast reminder occasionally
  useEffect(() => {
    if (!isLoading && user && role) {
      // Delay the toast to not overwhelm user on login
      const timer = setTimeout(() => {
        showStorefrontToastReminder(isStorefrontSetup, role);
      }, 10000); // Show after 10 seconds
      return () => clearTimeout(timer);
    }
  }, [isLoading, user, role, isStorefrontSetup]);

  // Merge notifications
  const allNotifications = [
    ...dbNotifications.map(n => ({ ...n, type: n.type as "order_update" | "wallet_credit" | "wallet_debit" | "system" })),
    ...realtimeNotifications,
  ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, 50);
  
  const totalUnread = dbUnreadCount + realtimeUnreadCount;
  
  const handleMarkAsRead = (id: string) => {
    // Check if it's a db notification
    if (dbNotifications.find(n => n.id === id)) {
      dbMarkAsRead(id);
    } else {
      rtMarkAsRead(id);
    }
  };
  
  const handleMarkAllAsRead = () => {
    dbMarkAllAsRead();
    rtMarkAllAsRead();
  };

  if (isLoading) {
    return <PageLoader />;
  }

  // Agent branding skeleton removed - single-role platform

  if (!user) {
    return null;
  }

  const requiresAdminApproval = adminApprovalSetting !== false;
  if (role === "admin" && requiresAdminApproval) {
    if (profile?.is_approved === false) {
      return <PendingApprovalScreen variant="suspended" />;
    }
    if (!isApproved) {
      return <PendingApprovalScreen />;
    }
  }

  // Agent approval checks removed - single-role platform

  const getInitials = (name: string | null | undefined, email: string) => {
    if (name) {
      return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
    }
    return email.slice(0, 2).toUpperCase();
  };

  return (
    <>
      {/* Full-page dark overlay for tutorial spotlight */}
      {showTutorialTooltip && (
        <div 
          className="fixed inset-0 bg-black/70 z-50 animate-in fade-in-0 duration-300 cursor-pointer"
          onClick={dismissTutorialTooltip}
        />
      )}
      
      <div className="flex min-h-screen w-full bg-background">
      <AppSidebar />
      <main className="flex-1 overflow-auto">
        {/* Top Header */}
        <header className={`sticky top-0 flex h-16 items-center justify-between border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 px-4 sm:px-6 ${showTutorialTooltip ? 'z-[60]' : 'z-40'}`}>
          <div className="flex items-center gap-3">
            {/* Animated Menu Button - Only on mobile */}
            {isMobile && (
              <AnimatedMenuButton 
                isOpen={openMobile} 
                onClick={() => setOpenMobile(!openMobile)}
              />
            )}
            <span className="text-sm text-muted-foreground hidden sm:block">
              Welcome, <span className="font-semibold text-foreground">{profile?.full_name?.split(" ")[0] || profile?.email?.split("@")[0]}</span>
            </span>
          </div>
          
          <div className="flex items-center gap-2 sm:gap-3">
            <div className={`relative ${showTutorialTooltip ? 'z-[60]' : ''}`}>
              {/* Ripple animation rings */}
              {showTutorialTooltip && (
                <>
                  <span className="absolute inset-0 rounded-full bg-primary/30 animate-ping" />
                  <span className="absolute inset-[-4px] rounded-full border-2 border-primary/50 animate-pulse" />
                </>
              )}
              
              <Button
                variant="ghost"
                size="icon"
                asChild
                className={`relative text-muted-foreground hover:text-foreground h-11 w-11 group transition-all duration-300 ${
                  showTutorialTooltip 
                    ? 'bg-background ring-2 ring-primary ring-offset-2 ring-offset-background rounded-full shadow-[0_0_25px_rgba(var(--primary),0.5)] scale-110' 
                    : ''
                }`}
              >
                <Link to="/tutorials" onClick={dismissTutorialTooltip}>
                  <img 
                    src={youtubeIcon} 
                    alt="Tutorials" 
                    className="h-6 w-6 transition-transform duration-200 group-hover:scale-110 dark:invert" 
                  />
                </Link>
              </Button>
              
              {/* Animated tutorial tooltip */}
              {showTutorialTooltip && (
                <div className="absolute top-full right-0 mt-4 z-[60] animate-in fade-in-0 zoom-in-95 slide-in-from-top-2 duration-300">
                  <div className="relative bg-popover border border-border rounded-xl shadow-2xl p-4 pr-10 min-w-[280px] max-w-[320px]">
                    <button
                      onClick={dismissTutorialTooltip}
                      className="absolute top-3 right-3 p-1 rounded-full hover:bg-muted transition-colors"
                      aria-label="Close tooltip"
                    >
                      <X className="h-4 w-4 text-muted-foreground" />
                    </button>
                    <p className="text-sm text-popover-foreground font-medium leading-relaxed">
                      🎬 Need help? Watch our tutorials to learn how to use the platform!
                    </p>
                    {/* Arrow pointer */}
                    <div className="absolute -top-2 right-6 w-0 h-0 border-l-[8px] border-l-transparent border-r-[8px] border-r-transparent border-b-[8px] border-b-border" />
                    <div className="absolute -top-[7px] right-6 w-0 h-0 border-l-[8px] border-l-transparent border-r-[8px] border-r-transparent border-b-[8px] border-b-popover" />
                  </div>
                </div>
              )}
            </div>
            
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              className="text-muted-foreground hover:text-foreground h-11 w-11"
            >
              {isDark ? <Sun className="h-6 w-6" /> : <Moon className="h-6 w-6" />}
            </Button>
            
            <NotificationCenter
              notifications={allNotifications}
              unreadCount={totalUnread}
              onMarkAsRead={handleMarkAsRead}
              onMarkAllAsRead={handleMarkAllAsRead}
            />

            {/* Avatar Dropdown */}
            <AvatarDropdown />
          </div>
        </header>
        
        <div className="p-4 sm:p-6 pb-20 md:pb-6">
          <Outlet />
        </div>

        {/* Global Announcement Popup */}
        <GlobalAnnouncementPopup />
      </main>
      
      {/* Live Chat Widget & AI Assistant - hidden for super_admin */}
      {/* Chatbot widgets hidden
      {role !== "super_admin" && (
        <>
          <LiveChatWidget />
          <AIAssistantWidget />
        </>
      )}
      */}

      {/* Mobile Bottom Navigation */}
      <BottomNav />
      
    </div>
    </>
  );
}

export function AppLayout() {
  return (
    <SidebarProvider>
      <LayoutContent />
    </SidebarProvider>
  );
}

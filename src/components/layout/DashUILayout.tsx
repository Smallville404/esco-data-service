import { useEffect, useState } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useBranding } from "@/contexts/BrandingContext";
import { usePlatformDefaults } from "@/contexts/PlatformDefaultsContext";
import { useSidebar } from "@/components/ui/sidebar";
import { DashUISidebar } from "./DashUISidebar";
import { DashUITopbar } from "./DashUITopbar";
import { BottomNav } from "./BottomNav";
import { useIsMobile } from "@/hooks/use-mobile";
import { PageLoader } from "@/components/ui/spinner";
import { PendingApprovalScreen } from "./PendingApprovalScreen";
import { useSmsNotificationListener } from "@/hooks/useSmsNotifications";
import { GlobalAnnouncementPopup } from "@/components/notifications/GlobalAnnouncementPopup";
import { LiveChatWidget } from "@/components/chat/LiveChatWidget";
import { ChatRealtimeBridge } from "@/components/chat/ChatRealtimeBridge";

export function DashUILayout() {
  const { openMobile, setOpenMobile } = useSidebar();
  const isMobile = useIsMobile();
  
  const { user, isLoading, isApproved, role, profile, refreshProfile } = useAuth();
  const { isBrandingLoading } = useBranding();
  const navigate = useNavigate();

  // SMS notification listener for low balance and commission alerts
  useSmsNotificationListener(user?.id);

  const { adminApprovalRequired } = usePlatformDefaults();

  useEffect(() => {
    if (!isLoading && !user) {
      navigate("/auth");
    }
  }, [user, isLoading, navigate]);

  if (isLoading || isBrandingLoading) {
    return <PageLoader />;
  }

  if (!user) {
    return null;
  }

  // Platform users (DB role `admin`) stay on pending screen until approved
  if (role === "admin" && adminApprovalRequired) {
    if (profile?.is_approved === false) {
      return <PendingApprovalScreen variant="suspended" />;
    }
    if (!isApproved) {
      return <PendingApprovalScreen onRefresh={refreshProfile} />;
    }
  }

  return (
    <div className="flex h-screen w-screen max-w-full overflow-hidden bg-background">
      <GlobalAnnouncementPopup />
      {/* Mobile Sidebar Overlay */}
      {isMobile && openMobile && (
        <div
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
          onClick={() => setOpenMobile(false)}
        />
      )}

      {/* Sidebar — fixed overlay on mobile (no flex width); static column on desktop */}
      <div className="w-0 shrink-0 overflow-visible md:w-64">
        <div
          className={`
            fixed inset-y-0 left-0 z-40 h-full w-64
            bg-[#1f2937] border-r border-slate-700/60
            transition-transform duration-300 ease-in-out
            md:static md:translate-x-0
            ${isMobile && !openMobile ? "-translate-x-full" : "translate-x-0"}
          `}
        >
          <DashUISidebar onClose={() => setOpenMobile(false)} />
        </div>
      </div>

      {/* Main Content */}
      <div className="min-w-0 flex-1 flex w-full flex-col overflow-hidden">
        {/* Top Navigation */}
        <DashUITopbar onMenuClick={() => setOpenMobile(!openMobile)} />

        {/* Page Content */}
        <main className="dashui-content min-w-0 w-full flex-1 overflow-auto bg-background">
          <div className="w-full max-w-none box-border p-3 pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:p-6 md:pb-6">
            <Outlet />
          </div>
        </main>
        <BottomNav />
      </div>
      <ChatRealtimeBridge />
      <LiveChatWidget />
    </div>
  );
}

import { Menu, Moon, Sun, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AvatarDropdown } from "./AvatarDropdown";
import { NotificationCenter } from "@/components/notifications/NotificationCenter";
import { useDbNotifications } from "@/hooks/useDbNotifications";
import { useNotifications } from "@/hooks/useNotifications";
import { useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { getPageTitleFromPath } from "@/lib/pageTitles";

interface DashUITopbarProps {
  onMenuClick?: () => void;
}

export function DashUITopbar({ onMenuClick }: DashUITopbarProps) {
  const location = useLocation();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  const {
    notifications: dbNotifications,
    unreadCount: dbUnreadCount,
    markAsRead: dbMarkAsRead,
    markAllAsRead: dbMarkAllAsRead,
  } = useDbNotifications();
  const {
    notifications: realtimeNotifications,
    unreadCount: realtimeUnreadCount,
    markAsRead: rtMarkAsRead,
    markAllAsRead: rtMarkAllAsRead,
  } = useNotifications();

  const allNotifications = [
    ...dbNotifications.map((n) => ({
      ...n,
      type: n.type as "order_update" | "wallet_credit" | "wallet_debit" | "system",
    })),
    ...realtimeNotifications,
  ]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 50);

  const totalUnread = dbUnreadCount + realtimeUnreadCount;

  const handleMarkAsRead = (id: string) => {
    if (dbNotifications.find((n) => n.id === id)) {
      dbMarkAsRead(id);
    } else {
      rtMarkAsRead(id);
    }
  };

  const handleMarkAllAsRead = () => {
    dbMarkAllAsRead();
    rtMarkAllAsRead();
  };

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted && resolvedTheme === "dark";

  const toggleTheme = () => {
    setTheme(isDark ? "light" : "dark");
  };

  const pageTitle = getPageTitleFromPath(location.pathname);

  return (
    <header className="relative z-30 h-16 bg-card border-b border-border flex items-center px-4 md:px-6 gap-4 shadow-sm">
      {/* Menu Button (Mobile) */}
      <button
        onClick={onMenuClick}
        className="md:hidden p-2 hover:bg-muted rounded-lg transition-colors"
      >
        <Menu className="w-5 h-5 text-foreground" />
      </button>

      <div className="hidden md:flex items-center text-muted-foreground">
        <Search className="w-5 h-5" />
      </div>

      <div className="flex-1 min-w-0">
        <h1 className="text-sm md:text-base font-semibold text-foreground truncate">{pageTitle}</h1>
      </div>

      <div className="flex items-center gap-1 md:gap-2">
        {/* Theme Toggle */}
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          className="rounded-lg"
        >
          {isDark ? (
            <Sun className="w-4 h-4" />
          ) : (
            <Moon className="w-4 h-4" />
          )}
        </Button>

        <NotificationCenter
          notifications={allNotifications}
          unreadCount={totalUnread}
          onMarkAsRead={handleMarkAsRead}
          onMarkAllAsRead={handleMarkAllAsRead}
        />

        {/* User Avatar Dropdown */}
        <AvatarDropdown />
      </div>
    </header>
  );
}

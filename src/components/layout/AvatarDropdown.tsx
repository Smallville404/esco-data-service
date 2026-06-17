import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { usePlatformDefaults } from "@/contexts/PlatformDefaultsContext";
import {
  Settings,
  MessageSquare,
  Users,
  LogOut,
  User,
} from "lucide-react";
import { signOut } from "@/lib/auth";
import { toast } from "sonner";
import {
  SneatUserDropdown,
  type SneatMenuItemConfig,
} from "@/components/layout/SneatUserMenu";

export function AvatarDropdown() {
  const { profile, role } = useAuth();
  const navigate = useNavigate();
  const { whatsappGroupLink: platformGroupLink, supportPhone: superAdminPhone } = usePlatformDefaults();

  const handleAdminChatSupport = () => {
    if (superAdminPhone) {
      const cleanNumber = superAdminPhone.replace(/[^0-9]/g, "");
      window.open(`https://wa.me/${cleanNumber}`, "_blank");
    } else {
      toast.error("Support phone not available.");
    }
  };

  const handleAdminJoinCommunity = () => {
    if (platformGroupLink) {
      window.open(platformGroupLink, "_blank");
    } else {
      toast.info("Community link not available.");
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate("/auth");
  };

  const displayName = profile?.full_name || "User";
  const displayEmail = profile?.email ?? "";

  const signOutItem: SneatMenuItemConfig = {
    icon: LogOut,
    label: "Sign Out",
    onClick: handleLogout,
    destructive: true,
  };

  if (role === "super_admin") {
    return (
      <SneatUserDropdown
        avatarUrl={profile?.avatar_url}
        name={displayName}
        email={displayEmail}
        sections={[
          [
            {
              icon: User,
              label: "Profile Settings",
              onClick: () => navigate("/settings"),
              showChevron: true,
            },
            {
              icon: Settings,
              label: "Platform Settings",
              onClick: () => navigate("/super-admin-settings"),
              showChevron: true,
            },
          ],
          [signOutItem],
        ]}
      />
    );
  }

  return (
    <SneatUserDropdown
      avatarUrl={profile?.avatar_url}
      name={displayName}
      email={displayEmail}
      sections={[
        [
          {
            icon: Settings,
            label: "Settings",
            onClick: () => navigate("/settings"),
            showChevron: true,
          },
        ],
        [
          {
            icon: MessageSquare,
            label: "Chat Support",
            onClick: handleAdminChatSupport,
          },
          {
            icon: Users,
            label: "Join Community",
            onClick: handleAdminJoinCommunity,
          },
        ],
        [signOutItem],
      ]}
    />
  );
}

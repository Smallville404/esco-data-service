import { useLocation, Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import {
  Home,
  ShoppingBag,
  Wallet,
  ReceiptText,
  Store,
  User,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  url: string;
  icon: React.ComponentType<{ className?: string }>;
}

const superAdminNav: NavItem[] = [
  { label: "Home", url: "/dashboard", icon: Home },
  { label: "Buy", url: "/orders", icon: ShoppingBag },
  { label: "Users", url: "/user-management", icon: Users },
  { label: "Wallet", url: "/super-admin-wallet", icon: Wallet },
  { label: "Me", url: "/settings", icon: User },
];

const STOREFRONT_URL = "/my-storefront";
const storefrontNavItem: NavItem = { label: "Store", url: STOREFRONT_URL, icon: Store };

function isStorefrontPath(pathname: string) {
  return (
    pathname === STOREFRONT_URL ||
    pathname.startsWith(`${STOREFRONT_URL}/`) ||
    pathname === "/my-market" ||
    pathname === "/storefront-payments"
  );
}

const userNav: NavItem[] = [
  { label: "Home", url: "/dashboard", icon: Home },
  { label: "Buy", url: "/purchase", icon: ShoppingBag },
  { label: "Wallet", url: "/wallet", icon: Wallet },
  { label: "Orders", url: "/history", icon: ReceiptText },
  storefrontNavItem,
];

export function BottomNav() {
  const { role } = useAuth();
  const location = useLocation();

  if (!role) return null;

  const navItems = role === "super_admin" ? superAdminNav : userNav;

  return (
    <nav className="fixed bottom-0 inset-x-0 z-50 w-full border-t border-border bg-card shadow-[0_-4px_16px_rgba(15,23,42,0.06)] dark:shadow-[0_-4px_16px_rgba(0,0,0,0.35)] md:hidden safe-area-bottom">
      <div className="flex h-16 w-full items-center justify-around px-1">
            {navItems.map((item) => {
              const isActive =
                item.url === STOREFRONT_URL
                  ? isStorefrontPath(location.pathname)
                  : location.pathname === item.url ||
                    location.pathname.startsWith(item.url + "/");

              return (
                <Link
                  key={item.url}
                  to={item.url}
                  className={cn(
                    "relative flex flex-col items-center justify-center gap-0.5 flex-1 h-12 mx-0.5 rounded-xl transition-all duration-300",
                    isActive
                      ? "bg-primary/15 text-primary"
                      : "text-muted-foreground"
                  )}
                >
                  <item.icon
                    className={cn(
                      "h-[20px] w-[20px] shrink-0 transition-transform",
                      isActive && "scale-105"
                    )}
                  />
                  <span
                    className={cn(
                      "text-[11px] leading-tight tracking-wide",
                      isActive ? "font-bold" : "font-medium"
                    )}
                  >
                    {item.label}
                  </span>
                </Link>
              );
            })}
      </div>
    </nav>
  );
}

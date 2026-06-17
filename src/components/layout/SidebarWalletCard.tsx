import { useNavigate } from "react-router-dom";
import { Loader2, Plus, Wallet } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useWalletRealtime } from "@/hooks/useWalletRealtime";

interface SidebarWalletCardProps {
  onNavigate?: () => void;
}

function formatSidebarBalance(amount: number) {
  return amount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function SidebarWalletCard({ onNavigate }: SidebarWalletCardProps) {
  const navigate = useNavigate();
  const { role } = useAuth();
  const { balance, isLoading } = useWalletRealtime();

  if (role === "super_admin") {
    return null;
  }

  const handleTopUp = () => {
    navigate("/wallet");
    onNavigate?.();
  };

  return (
    <div className="sidebar-wallet-card">
      <div className="sidebar-wallet-head">
        <div className="sidebar-wallet-head-left">
          <span className="sidebar-wallet-icon" aria-hidden>
            <Wallet className="h-3.5 w-3.5" />
          </span>
          <span className="sidebar-wallet-label">Wallet</span>
        </div>
        <button type="button" onClick={handleTopUp} className="sidebar-wallet-topup-btn">
          <Plus className="h-3.5 w-3.5" />
          Top Up
        </button>
      </div>

      <div className="sidebar-wallet-balance">
        {isLoading ? (
          <Loader2 className="sidebar-wallet-spinner h-5 w-5 animate-spin" />
        ) : (
          <>
            <span className="sidebar-wallet-currency">GHS</span>
            <span className="sidebar-wallet-amount">{formatSidebarBalance(balance ?? 0)}</span>
          </>
        )}
      </div>
    </div>
  );
}

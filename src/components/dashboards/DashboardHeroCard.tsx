import type { ReactNode } from "react";
import { DashboardHeroBackdrop } from "./DashboardHeroBackdrop";

type DashboardHeroCardProps = {
  children: ReactNode;
};

/** Shared animated burnt-orange hero shell for admin and super-admin dashboards */
export function DashboardHeroCard({ children }: DashboardHeroCardProps) {
  return (
    <div className="dashboard-hero-card dashboard-hero-card--animated">
      <DashboardHeroBackdrop />
      <div className="dashboard-hero-content">{children}</div>
    </div>
  );
}

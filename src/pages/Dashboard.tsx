import { useAuth } from "@/contexts/AuthContext";
import { SuperAdminDashboard } from "@/components/dashboards/SuperAdminDashboard";
import { AdminDashboard } from "@/components/dashboards/AdminDashboard";

export default function Dashboard() {
  const { role } = useAuth();

  switch (role) {
    case "super_admin":
      return <SuperAdminDashboard />;
    case "admin":
      return <AdminDashboard />;
    default:
      return (
        <div className="flex items-center justify-center h-[50vh]">
          <p className="text-muted-foreground">Loading dashboard...</p>
        </div>
      );
  }
}

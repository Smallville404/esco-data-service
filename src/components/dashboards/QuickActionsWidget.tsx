import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { 
  Users, 
  DollarSign, 
  Settings, 
  Server,
  ToggleLeft,
  Key,
  FileText,
  Calculator
} from "lucide-react";
import { Link } from "react-router-dom";

const quickActions = [
  {
    label: "User Management",
    description: "Approve & manage users",
    icon: Users,
    href: "/user-management",
    color: "text-blue-500",
    bgColor: "bg-blue-500/10",
  },
  {
    label: "Pricing Settings",
    description: "Configure data prices",
    icon: DollarSign,
    href: "/data-packages-pricing",
    color: "text-success",
    bgColor: "bg-success/10",
  },
  {
    label: "API Providers",
    description: "Manage external APIs",
    icon: Server,
    href: "/external-api-management",
    color: "text-purple-500",
    bgColor: "bg-purple-500/10",
  },
  {
    label: "Operation Gates",
    description: "Control platform features",
    icon: ToggleLeft,
    href: "/operation-gates",
    color: "text-warning",
    bgColor: "bg-warning/10",
  },
  {
    label: "Registration Codes",
    description: "Manage signup codes",
    icon: Key,
    href: "/promotion-codes",
    color: "text-pink-500",
    bgColor: "bg-pink-500/10",
  },
  {
    label: "Audit Logs",
    description: "View system logs",
    icon: FileText,
    href: "/audit-logs",
    color: "text-orange-500",
    bgColor: "bg-orange-500/10",
  },
  {
    label: "Check Profits",
    description: "Analyze profit margins",
    icon: Calculator,
    href: "/check-profits",
    color: "text-cyan-500",
    bgColor: "bg-cyan-500/10",
  },
  {
    label: "Super Admin Tools",
    description: "Advanced controls",
    icon: Settings,
    href: "/super-admin-tools",
    color: "text-red-500",
    bgColor: "bg-red-500/10",
  },
];

export function QuickActionsWidget() {
  return (
    <Card className="glass">
      <CardHeader className="pb-2">
        <CardTitle className="text-lg font-semibold">Quick Actions</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {quickActions.map((action) => (
            <Button
              key={action.label}
              asChild
              variant="ghost"
              className="h-auto p-4 flex-col items-start justify-start gap-2 hover:bg-accent/50"
            >
              <Link to={action.href}>
                <div className={`p-2 rounded-lg ${action.bgColor}`}>
                  <action.icon className={`h-5 w-5 ${action.color}`} />
                </div>
                <div className="text-left">
                  <p className="text-sm font-medium text-foreground">{action.label}</p>
                  <p className="text-xs text-muted-foreground">{action.description}</p>
                </div>
              </Link>
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

import { type ReactNode } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Key, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ApiSettingsTab {
  id: string;
  label: string;
  icon: ReactNode;
}

interface ApiSettingsShellProps {
  title: string;
  description: string;
  keyPrefix: string;
  stats: { label: string; value: string }[];
  tabs: ApiSettingsTab[];
  activeTab: string;
  onTabChange: (id: string) => void;
  children: ReactNode;
}

export function ApiSettingsPanel({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-[#e4e6eb] bg-white shadow-sm",
        className,
      )}
    >
      <div className="border-b border-[#e4e6eb] px-4 py-3.5 sm:px-5">
        <h2 className="text-base font-bold text-[#384152]">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-[#697a8d]">{description}</p>}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </div>
  );
}

export function ApiSettingsShell({
  title,
  description,
  keyPrefix,
  stats,
  tabs,
  activeTab,
  onTabChange,
  children,
}: ApiSettingsShellProps) {
  return (
    <div className="api-settings-page mx-auto w-full max-w-[90rem] animate-fade-in pb-8">
      <div className="mb-6 overflow-hidden rounded-xl border border-[#e4e6eb] bg-gradient-to-br from-[#eef0ff] via-white to-[#f8f9fb] shadow-sm">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#f97316] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              <Key className="h-3 w-3" />
              API
            </span>
            <h1 className="mt-3 text-2xl font-bold text-[#384152] sm:text-3xl">{title}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#697a8d]">{description}</p>
            <p className="mt-2 text-xs text-[#8a94a6]">
              Keys use the{" "}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[#f97316]">{keyPrefix}</code>{" "}
              prefix. Never share secret keys in client-side code.
            </p>
          </div>
          <Button
            asChild
            variant="outline"
            className="shrink-0 rounded-lg border-[#e4e6eb] bg-white font-semibold text-[#f97316] hover:bg-[#eef0ff]"
          >
            <Link to="/api-docs" className="gap-2">
              <BookOpen className="h-4 w-4" />
              API reference
            </Link>
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-px border-t border-[#e4e6eb] bg-[#e4e6eb] sm:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.label} className="bg-white px-4 py-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#a1acb8]">{stat.label}</p>
              <p className="mt-0.5 text-lg font-bold text-[#384152]">{stat.value}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="mb-5 lg:hidden">
        <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wide text-[#a1acb8]">
          Section
        </label>
        <div className="relative">
          <select
            value={activeTab}
            onChange={(e) => onTabChange(e.target.value)}
            className="w-full appearance-none rounded-lg border border-[#e4e6eb] bg-white py-2.5 pl-3 pr-10 text-sm font-semibold text-[#384152]"
          >
            {tabs.map((tab) => (
              <option key={tab.id} value={tab.id}>
                {tab.label}
              </option>
            ))}
          </select>
          <Menu className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#697a8d]" />
        </div>
      </div>

      <div className="hidden gap-2 rounded-xl border border-[#e4e6eb] bg-white p-1.5 shadow-sm lg:mb-6 lg:flex">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            className={cn(
              "flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-all",
              activeTab === tab.id
                ? "bg-[#f97316] text-white shadow-sm"
                : "text-[#697a8d] hover:bg-[#f8f9fb] hover:text-[#f97316]",
            )}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      <div className="space-y-5">{children}</div>
    </div>
  );
}

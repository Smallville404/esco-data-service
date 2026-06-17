import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Key, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
export interface ApiDocsNavItem {
  id: string;
  label: string;
  children?: { id: string; label: string }[];
}

interface ApiDocsLayoutProps {
  title: string;
  description: string;
  version?: string;
  baseUrl: string;
  keyPrefix: string;
  manageKeysTo?: string;
  manageKeysLabel?: string;
  nav: ApiDocsNavItem[];
  children: ReactNode;
}

export function ApiDocsSection({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="api-docs-section scroll-mt-24">
      <div className="mb-5">
        <h2 className="text-xl font-bold text-[#384152] sm:text-2xl">{title}</h2>
        {description && <p className="mt-1.5 text-sm leading-relaxed text-[#697a8d]">{description}</p>}
      </div>
      <div className="space-y-6">{children}</div>
    </section>
  );
}

export function ApiDocsLayout({
  title,
  description,
  version = "v1",
  baseUrl,
  keyPrefix,
  manageKeysTo = "/api-settings",
  manageKeysLabel = "Manage API keys",
  nav,
  children,
}: ApiDocsLayoutProps) {
  const [activeId, setActiveId] = useState(nav[0]?.id ?? "");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const allIds = nav.flatMap((item) => [item.id, ...(item.children?.map((c) => c.id) ?? [])]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target.id) {
          setActiveId(visible[0].target.id);
        }
      },
      { rootMargin: "-20% 0px -55% 0px", threshold: [0, 0.25, 0.5] },
    );

    allIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [allIds]);

  const scrollTo = (id: string) => {
    setMobileNavOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const NavLinks = () => (
    <nav className="space-y-1">
      {nav.map((item) => (
        <div key={item.id}>
          <button
            type="button"
            onClick={() => scrollTo(item.id)}
            className={cn(
              "api-docs-nav-link w-full rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors",
              activeId === item.id
                ? "bg-[#f97316] text-white"
                : "text-[#566a7f] hover:bg-[rgba(105,108,255,0.08)] hover:text-[#f97316]",
            )}
          >
            {item.label}
          </button>
          {item.children?.map((child) => (
            <button
              key={child.id}
              type="button"
              onClick={() => scrollTo(child.id)}
              className={cn(
                "api-docs-nav-link ml-3 mt-0.5 w-[calc(100%-0.75rem)] rounded-lg px-3 py-1.5 text-left text-xs font-medium transition-colors",
                activeId === child.id
                  ? "bg-[#eef0ff] text-[#f97316]"
                  : "text-[#697a8d] hover:bg-[#f8f9fb] hover:text-[#f97316]",
              )}
            >
              {child.label}
            </button>
          ))}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="api-docs-page mx-auto w-full max-w-[90rem] animate-fade-in pb-8">
      {/* Hero */}
      <div className="mb-6 overflow-hidden rounded-xl border border-[#e4e6eb] bg-gradient-to-br from-[#eef0ff] via-white to-[#f8f9fb] shadow-sm">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[#f97316] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                <BookOpen className="h-3 w-3" />
                REST API
              </span>
              <span className="rounded-md bg-[#e7e7ff] px-2 py-0.5 font-mono text-[10px] font-bold text-[#f97316]">
                {version}
              </span>
            </div>
            <h1 className="mt-3 text-2xl font-bold text-[#384152] sm:text-3xl">{title}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#697a8d]">{description}</p>
            <p className="mt-3 text-xs text-[#8a94a6]">
              API keys use the <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[#f97316]">{keyPrefix}</code> prefix.
            </p>
          </div>
          {manageKeysTo && (
            <Button
              asChild
              className="shrink-0 rounded-lg bg-[#f97316] font-semibold text-white hover:bg-[#ea580c]"
            >
              <Link to={manageKeysTo} className="gap-2">
                <Key className="h-4 w-4" />
                {manageKeysLabel}
              </Link>
            </Button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-px border-t border-[#e4e6eb] bg-[#e4e6eb] sm:grid-cols-4">
          {[
            { label: "Base URL", value: baseUrl },
            { label: "Auth", value: "X-API-Key header" },
            { label: "Format", value: "application/json" },
            { label: "Rate limit", value: "60 req / min" },
          ].map((fact) => (
            <div key={fact.label} className="bg-white px-4 py-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#a1acb8]">{fact.label}</p>
              <p className="mt-0.5 truncate font-mono text-xs font-semibold text-[#384152]" title={fact.value}>
                {fact.value}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Mobile nav toggle */}
      <div className="mb-4 lg:hidden">
        <Button
          type="button"
          variant="outline"
          className="w-full justify-between rounded-lg border-[#e4e6eb] text-[#566a7f]"
          onClick={() => setMobileNavOpen((o) => !o)}
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Menu className="h-4 w-4" />
            On this page
          </span>
          <span className="text-xs text-[#697a8d]">{nav.find((n) => n.id === activeId)?.label ?? "…"}</span>
        </Button>
        {mobileNavOpen && (
          <div className="mt-2 rounded-xl border border-[#e4e6eb] bg-white p-3 shadow-sm">
            <NavLinks />
          </div>
        )}
      </div>

      <div className="flex gap-8 lg:gap-10">
        <aside className="hidden w-56 shrink-0 lg:block">
          <div className="sticky top-20">
            <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-wider text-[#a1acb8]">
              Documentation
            </p>
            <NavLinks />
          </div>
        </aside>

        <div className="min-w-0 flex-1 space-y-14">{children}</div>
      </div>
    </div>
  );
}

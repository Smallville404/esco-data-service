import { Link } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function PlatformSettingsSection({
  icon: Icon,
  title,
  description,
  children,
  footer,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section className="wallet-history-card overflow-hidden">
      <div className="orders-table-toolbar">
        <div className="flex items-start gap-3">
          <div className="platform-settings-section-icon" aria-hidden>
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <h5>{title}</h5>
            <small>{description}</small>
          </div>
        </div>
      </div>
      <div className="platform-settings-section-body">{children}</div>
      {footer && <div className="platform-settings-section-footer">{footer}</div>}
    </section>
  );
}

export function SettingsRelatedLinks({
  links,
}: {
  links: { title: string; description: string; href: string }[];
}) {
  return (
    <div className="sneat-settings-related-grid">
      {links.map((link) => (
        <Link key={link.href} to={link.href} className="sneat-settings-related-card">
          <strong>{link.title}</strong>
          <span>{link.description}</span>
        </Link>
      ))}
    </div>
  );
}

import { cn } from "@/lib/utils";

interface SneatFieldLabelProps {
  htmlFor?: string;
  children: React.ReactNode;
  required?: boolean;
  className?: string;
}

export function SneatFieldLabel({ htmlFor, children, required, className }: SneatFieldLabelProps) {
  return (
    <label htmlFor={htmlFor} className={cn("sneat-field-label", className)}>
      {children}
      {required && <span className="sneat-field-required"> *</span>}
    </label>
  );
}

export function SneatFieldGroup({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={cn("sneat-field-group", className)}>{children}</div>;
}

export const sneatFieldInputClass =
  "sneat-field-input flex h-11 w-full rounded-[10px] border border-[#d9dee3] bg-[#fafbfc] px-3.5 text-[0.9375rem] text-[#566a7f] shadow-none transition-colors placeholder:text-[#b4bdc6] focus-visible:border-[#f97316] focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-[#f97316]/15";

export const sneatFieldTextareaClass =
  "sneat-field-input sneat-field-textarea min-h-[100px] resize-y py-3";

export function SneatProductSection({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <section className="sneat-product-section">
      <h3 className="sneat-product-section-title">
        {Icon && <Icon className="h-4 w-4 text-[#f97316]" />}
        {title}
      </h3>
      {children}
    </section>
  );
}

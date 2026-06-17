import { cn } from "@/lib/utils";

const METHOD_STYLES = {
  GET: "bg-[#03c3ec]/15 text-[#03a9f4] border-[#03c3ec]/30",
  POST: "bg-[#71dd37]/15 text-[#00a76f] border-[#71dd37]/35",
  PUT: "bg-[#ffab00]/15 text-[#e69a00] border-[#ffab00]/35",
  PATCH: "bg-[#f97316]/15 text-[#f97316] border-[#f97316]/35",
  DELETE: "bg-[#ff3e1d]/15 text-[#ff3e1d] border-[#ff3e1d]/35",
} as const;

export function MethodBadge({
  method,
  className,
}: {
  method: keyof typeof METHOD_STYLES;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex min-w-[3.25rem] items-center justify-center rounded-md border px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wide",
        METHOD_STYLES[method],
        className,
      )}
    >
      {method}
    </span>
  );
}

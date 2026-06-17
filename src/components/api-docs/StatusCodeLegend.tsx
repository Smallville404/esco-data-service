const STATUSES = [
  { code: "0", label: "pending", color: "bg-[#fff1dc] text-[#e69a00]" },
  { code: "1", label: "processing", color: "bg-[#e0f5fb] text-[#03a9f4]" },
  { code: "2", label: "completed", color: "bg-[#e8f8ef] text-[#00a76f]" },
  { code: "3", label: "failed", color: "bg-[#ffe7e7] text-[#ff3e1d]" },
  { code: "4", label: "refunded", color: "bg-[#e7e7ff] text-[#f97316]" },
];

export function StatusCodeLegend() {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {STATUSES.map((s) => (
        <div
          key={s.code}
          className="flex flex-col items-center rounded-lg border border-[#e4e6eb] bg-white px-2 py-3 text-center"
        >
          <span className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold ${s.color}`}>{s.code}</span>
          <span className="mt-1.5 text-xs font-medium text-[#697a8d]">{s.label}</span>
        </div>
      ))}
    </div>
  );
}

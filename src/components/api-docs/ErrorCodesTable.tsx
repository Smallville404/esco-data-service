const ERROR_ROWS = [
  { http: "400", code: "INVALID_REQUEST", description: "Missing or invalid request parameters" },
  { http: "401", code: "UNAUTHORIZED", description: "Invalid or missing API key" },
  { http: "402", code: "INSUFFICIENT_BALANCE", description: "Wallet balance too low for this order" },
  { http: "403", code: "IP_NOT_ALLOWED", description: "Request from a non-whitelisted IP address" },
  { http: "404", code: "PLAN_NOT_FOUND", description: "Requested plan or order was not found" },
  { http: "409", code: "DUPLICATE_REQUEST", description: "Idempotency key already used" },
  { http: "429", code: "RATE_LIMITED", description: "Too many requests — retry after a short delay" },
  { http: "503", code: "OUT_OF_STOCK", description: "Network or plan temporarily unavailable" },
];

export function ErrorCodesTable() {
  return (
    <div className="overflow-hidden rounded-xl border border-[#e4e6eb] bg-white shadow-sm">
      <div className="border-b border-[#e4e6eb] px-4 py-3 sm:px-5">
        <h3 className="text-base font-bold text-[#384152]">Error codes</h3>
        <p className="mt-0.5 text-xs text-[#697a8d]">Standard HTTP status and application error codes</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] text-sm">
          <thead>
            <tr className="border-b border-[#e4e6eb] bg-[#f8f9fb]">
              <th className="px-4 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-[#697a8d]">HTTP</th>
              <th className="px-4 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-[#697a8d]">Code</th>
              <th className="px-4 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-[#697a8d]">Description</th>
            </tr>
          </thead>
          <tbody>
            {ERROR_ROWS.map((row) => (
              <tr key={row.code} className="border-b border-[#e4e6eb] last:border-0">
                <td className="px-4 py-3">
                  <span className="rounded-md bg-[#f1f2f6] px-2 py-0.5 font-mono text-xs font-bold text-[#384152]">
                    {row.http}
                  </span>
                </td>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-[#f97316]">{row.code}</td>
                <td className="px-4 py-3 text-[#566a7f]">{row.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

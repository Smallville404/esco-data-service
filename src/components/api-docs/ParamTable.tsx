export interface ParamRow {
  name: string;
  type: string;
  required?: boolean;
  description: string;
}

export function ParamTable({
  title,
  rows,
}: {
  title?: string;
  rows: ParamRow[];
}) {
  return (
    <div className="api-docs-param-table overflow-hidden rounded-lg border border-[#e4e6eb]">
      {title && (
        <div className="border-b border-[#e4e6eb] bg-[#f8f9fb] px-4 py-2.5">
          <p className="text-xs font-bold uppercase tracking-wide text-[#697a8d]">{title}</p>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] text-sm">
          <thead>
            <tr className="border-b border-[#e4e6eb] bg-[#f8f9fb]">
              <th className="px-4 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-[#697a8d]">
                Field
              </th>
              <th className="px-4 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-[#697a8d]">
                Type
              </th>
              <th className="px-4 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-[#697a8d]">
                Required
              </th>
              <th className="px-4 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-[#697a8d]">
                Description
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name} className="border-b border-[#e4e6eb] last:border-0">
                <td className="px-4 py-3 font-mono text-xs font-semibold text-[#f97316]">{row.name}</td>
                <td className="px-4 py-3 text-[#697a8d]">{row.type}</td>
                <td className="px-4 py-3">
                  {row.required ? (
                    <span className="rounded bg-[#ffe7e7] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#ff3e1d]">
                      Yes
                    </span>
                  ) : (
                    <span className="text-xs text-[#a1acb8]">No</span>
                  )}
                </td>
                <td className="px-4 py-3 text-[#566a7f]">{row.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

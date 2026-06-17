import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { CodeBlock } from "./CodeBlock";
import { MethodBadge } from "./MethodBadge";
import { ParamTable, type ParamRow } from "./ParamTable";

interface EndpointCardProps {
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  endpoint: string;
  title: string;
  description: string;
  requestBody?: string;
  successResponse?: string;
  errorResponse?: string;
  headers?: string;
  parameters?: ParamRow[];
  pathParams?: ParamRow[];
}

export function EndpointCard({
  method,
  endpoint,
  title,
  description,
  requestBody,
  successResponse,
  errorResponse,
  headers,
  parameters,
  pathParams,
}: EndpointCardProps) {
  const copyEndpoint = () => {
    navigator.clipboard.writeText(endpoint);
    toast({ title: "Copied", description: "Endpoint URL copied" });
  };

  return (
    <article className="api-docs-endpoint overflow-hidden rounded-xl border border-[#e4e6eb] bg-white shadow-sm">
      <div className="border-b border-[#e4e6eb] bg-[#f8f9fb] px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <MethodBadge method={method} />
          <h3 className="text-base font-bold text-[#384152] sm:text-lg">{title}</h3>
        </div>
        <p className="mt-2 text-sm text-[#697a8d]">{description}</p>
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#e4e6eb] bg-[#1e1e2e] px-3 py-2.5">
          <code className="min-w-0 flex-1 break-all font-mono text-xs leading-relaxed text-[#cdd6f4]">
            {endpoint}
          </code>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0 text-[#a6adc8] hover:bg-[#313244] hover:text-white"
            onClick={copyEndpoint}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="space-y-6 px-4 py-5 sm:px-5">
        {headers && (
          <div>
            <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#697a8d]">Headers</h4>
            <CodeBlock code={headers} language="bash" showLineNumbers={false} />
          </div>
        )}

        {pathParams && pathParams.length > 0 && (
          <ParamTable title="Path parameters" rows={pathParams} />
        )}

        {parameters && parameters.length > 0 && (
          <ParamTable title="Body parameters" rows={parameters} />
        )}

        {requestBody && (
          <div>
            <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#697a8d]">Request body</h4>
            <CodeBlock code={requestBody} language="json" title="request.json" />
          </div>
        )}

        {successResponse && (
          <div>
            <h4 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#00a76f]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#71dd37]" />
              200 OK — Success
            </h4>
            <CodeBlock code={successResponse} language="json" title="response.json" />
          </div>
        )}

        {errorResponse && (
          <div>
            <h4 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#ff3e1d]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#ff3e1d]" />
              Error response
            </h4>
            <CodeBlock code={errorResponse} language="json" title="error.json" />
          </div>
        )}
      </div>
    </article>
  );
}

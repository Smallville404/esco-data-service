import { useState } from "react";
import { ApiDocsLayout, ApiDocsSection } from "@/components/api-docs/ApiDocsLayout";
import { EndpointCard } from "@/components/api-docs/EndpointCard";
import { CodeBlock } from "@/components/api-docs/CodeBlock";
import { ErrorCodesTable } from "@/components/api-docs/ErrorCodesTable";
import { StatusCodeLegend } from "@/components/api-docs/StatusCodeLegend";

const NAV = [
  { id: "introduction", label: "Introduction" },
  { id: "authentication", label: "Authentication" },
  {
    id: "endpoints",
    label: "Endpoints",
    children: [
      { id: "single-order", label: "Single order" },
      { id: "batch-orders", label: "Batch orders" },
      { id: "afa-order", label: "AFA registration" },
      { id: "order-status", label: "Order status" },
      { id: "balance", label: "Wallet balance" },
    ],
  },
  { id: "examples", label: "Code examples" },
  { id: "errors", label: "Errors" },
];

const REQUEST_HEADERS = `Content-Type: application/json
X-API-Key: agk_your_api_key_here
X-Idempotency-Key: unique_request_id (optional)`;

export default function AgentAPIDocumentation() {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
  const baseUrl = `${supabaseUrl}/functions/v1`;
  const [exampleLang, setExampleLang] = useState<"javascript" | "python" | "curl">("javascript");

  const endpoints = {
    orders: `${baseUrl}/orders`,
    batch: `${baseUrl}/orders/batch`,
    afa: `${baseUrl}/orders/afa`,
    status: `${baseUrl}/orders/status/{order_id}`,
    balance: `${baseUrl}/orders/balance`,
  };

  const jsExample = `const response = await fetch("${endpoints.orders}", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-API-Key": process.env.API_KEY,
    "X-Idempotency-Key": "order-001",
  },
  body: JSON.stringify({
    phone_number: "0241234567",
    network: "MTN",
    plan_size_gb: 1,
    reference: "ORDER-001",
  }),
});

const data = await response.json();
if (!data.success) throw new Error(data.error);
console.log(data.data.orderId, data.data.remainingBalance);`;

  const pythonExample = `import requests

response = requests.post(
    "${endpoints.orders}",
    headers={
        "Content-Type": "application/json",
        "X-API-Key": API_KEY,
        "X-Idempotency-Key": "order-001",
    },
    json={
        "phone_number": "0241234567",
        "network": "MTN",
        "plan_size_gb": 1,
        "reference": "ORDER-001",
    },
)
data = response.json()
if not data.get("success"):
    raise RuntimeError(data.get("error"))
print(data["data"]["orderId"])`;

  const curlExample = `curl -X POST "${endpoints.orders}" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: agk_your_api_key_here" \\
  -H "X-Idempotency-Key: order-001" \\
  -d '{
    "phone_number": "0241234567",
    "network": "MTN",
    "plan_size_gb": 1,
    "reference": "ORDER-001"
  }'`;

  const examples = {
    javascript: { code: jsExample, language: "javascript" as const },
    python: { code: pythonExample, language: "python" as const },
    curl: { code: curlExample, language: "bash" as const },
  };

  return (
    <ApiDocsLayout
      title="Merchant API Reference"
      description="Integrate your website or app to place data bundle orders, check status, and manage wallet balance using your merchant API key."
      baseUrl={baseUrl}
      keyPrefix="agk_"
      manageKeysTo="/api-settings"
      manageKeysLabel="Manage API keys"
      nav={NAV}
    >
      <ApiDocsSection
        id="introduction"
        title="Introduction"
        description="The Merchant API is a REST JSON API. All requests are authenticated with an API key tied to your wallet and pricing."
      >
        <div className="rounded-xl border border-[#e4e6eb] bg-white p-4 shadow-sm sm:p-5">
          <ol className="space-y-3 text-sm text-[#566a7f]">
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#f97316] text-xs font-bold text-white">
                1
              </span>
              <span>
                Create an API key from <strong className="text-[#384152]">API Settings</strong> in your dashboard.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#f97316] text-xs font-bold text-white">
                2
              </span>
              <span>
                Send <code className="font-mono text-[#f97316]">X-API-Key</code> on every request.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#f97316] text-xs font-bold text-white">
                3
              </span>
              <span>
                Use <code className="font-mono text-[#f97316]">X-Idempotency-Key</code> on POST requests to safely retry without duplicate charges.
              </span>
            </li>
          </ol>
        </div>
      </ApiDocsSection>

      <ApiDocsSection
        id="authentication"
        title="Authentication"
        description="Include your secret API key in the X-API-Key header. Never expose keys in client-side browser code."
      >
        <CodeBlock code={REQUEST_HEADERS} language="bash" title="Required headers" showLineNumbers={false} />
      </ApiDocsSection>

      <ApiDocsSection id="endpoints" title="Endpoints" description="All endpoints accept and return JSON.">

        <div id="single-order" className="scroll-mt-24">
          <EndpointCard
            method="POST"
            endpoint={endpoints.orders}
            title="Process single order"
            description="Submit one data bundle order. Amount is debited from your wallet using your tier pricing."
            headers={REQUEST_HEADERS}
            parameters={[
              { name: "phone_number", type: "string", required: true, description: "10-digit Ghana number (e.g. 0241234567)" },
              { name: "network", type: "string", required: true, description: "MTN, Telecel, or AirtelTigo / iShare" },
              { name: "plan_size_gb", type: "number", required: true, description: "Bundle size in GB" },
              { name: "reference", type: "string", description: "Your external reference (optional)" },
            ]}
            requestBody={`{
  "phone_number": "0241234567",
  "network": "MTN",
  "plan_size_gb": 1,
  "reference": "ORDER-001"
}`}
            successResponse={`{
  "success": true,
  "data": {
    "orderId": "uuid",
    "status": "pending",
    "transactionReference": "TXN-123456",
    "phoneNumber": "0241234567",
    "network": "MTN",
    "planSizeGb": 1,
    "amount": 5.00,
    "remainingBalance": 95.00,
    "createdAt": "2024-01-15T10:30:00Z"
  }
}`}
            errorResponse={`{
  "success": false,
  "error": "Insufficient balance",
  "code": "INSUFFICIENT_BALANCE",
  "available": 3.50,
  "required": 5.00
}`}
          />
        </div>

        <div id="batch-orders" className="scroll-mt-24">
          <EndpointCard
            method="POST"
            endpoint={endpoints.batch}
            title="Process batch orders"
            description="Submit up to 50 orders in one request. Failed items are reported per row without failing the entire batch."
            headers={REQUEST_HEADERS}
            requestBody={`{
  "orders": [
    {
      "phone_number": "0241234567",
      "network": "MTN",
      "plan_size_gb": 1,
      "reference": "BATCH-001-1"
    },
    {
      "phone_number": "0551234567",
      "network": "Telecel",
      "plan_size_gb": 2,
      "reference": "BATCH-001-2"
    }
  ]
}`}
            successResponse={`{
  "success": true,
  "data": {
    "totalOrders": 2,
    "successCount": 2,
    "failedCount": 0,
    "totalAmount": 12.00,
    "remainingBalance": 88.00,
    "results": [
      { "orderId": "uuid-1", "reference": "BATCH-001-1", "status": "pending", "success": true },
      { "orderId": "uuid-2", "reference": "BATCH-001-2", "status": "pending", "success": true }
    ]
  }
}`}
          />
        </div>

        <div id="afa-order" className="scroll-mt-24">
          <EndpointCard
            method="POST"
            endpoint={endpoints.afa}
            title="AFA registration order"
            description="Submit an AFA (Ghana Card / Voters ID) registration on behalf of a customer."
            headers={REQUEST_HEADERS}
            parameters={[
              { name: "customer_name", type: "string", required: true, description: "Customer full name" },
              { name: "customer_phone", type: "string", required: true, description: "10-digit phone number" },
              { name: "region", type: "string", required: true, description: "Ghana region" },
              { name: "occupation", type: "string", required: true, description: "Customer occupation" },
              { name: "card_type", type: "string", required: true, description: "gha-card or voters-id" },
              { name: "card_id", type: "string", required: true, description: "ID number on the card" },
            ]}
            requestBody={`{
  "customer_name": "John Doe",
  "customer_phone": "0241234567",
  "region": "Greater Accra",
  "occupation": "Trader",
  "card_type": "gha-card",
  "card_id": "GHA-1234567890"
}`}
            successResponse={`{
  "success": true,
  "data": {
    "afa_order_id": "uuid",
    "amount": 5.00,
    "status": "pending",
    "remaining_balance": 95.00
  }
}`}
          />
        </div>

        <div id="order-status" className="scroll-mt-24">
          <EndpointCard
            method="GET"
            endpoint={endpoints.status}
            title="Check order status"
            description="Poll order delivery status by order UUID or your reference."
            headers={`X-API-Key: agk_your_api_key_here`}
            pathParams={[
              { name: "{order_id}", type: "string", required: true, description: "Order UUID or reference in the URL path" },
            ]}
            successResponse={`{
  "success": true,
  "status": "completed",
  "status_code": 2,
  "message": "Order has been successfully delivered",
  "order_id": "uuid",
  "reference": "ORDER-001",
  "network": "MTN",
  "plan": "1GB",
  "phone_number": "0241234567",
  "amount": 5.00,
  "created_at": "2024-01-15T10:30:00Z"
}`}
          />
          <StatusCodeLegend />
        </div>

        <div id="balance" className="scroll-mt-24">
          <EndpointCard
            method="GET"
            endpoint={endpoints.balance}
            title="Wallet balance"
            description="Returns your current wallet balance in GHS."
            headers={`X-API-Key: agk_your_api_key_here`}
            successResponse={`{
  "success": true,
  "data": {
    "balance": 150.50,
    "currency": "GHS"
  }
}`}
          />
        </div>
      </ApiDocsSection>

      <ApiDocsSection id="examples" title="Code examples" description="Copy-ready samples for popular languages.">
        <div className="flex flex-wrap gap-2">
          {(["javascript", "python", "curl"] as const).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => setExampleLang(lang)}
              className={
                exampleLang === lang
                  ? "rounded-lg bg-[#f97316] px-4 py-2 text-sm font-semibold text-white"
                  : "rounded-lg border border-[#e4e6eb] bg-white px-4 py-2 text-sm font-medium text-[#566a7f] hover:border-[#f97316]/40"
              }
            >
              {lang === "curl" ? "cURL" : lang.charAt(0).toUpperCase() + lang.slice(1)}
            </button>
          ))}
        </div>
        <CodeBlock
          code={examples[exampleLang].code}
          language={examples[exampleLang].language}
          title={exampleLang}
        />
      </ApiDocsSection>

      <ApiDocsSection id="errors" title="Errors" description="Handle failures consistently in your integration.">
        <ErrorCodesTable />
      </ApiDocsSection>
    </ApiDocsLayout>
  );
}

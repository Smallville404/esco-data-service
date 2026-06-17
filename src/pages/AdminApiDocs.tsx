import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import {
  Globe,
  Shield,
  Zap,
  FileJson,
  Key,
  BookOpen,
  Code2,
  Terminal,
  Braces,
  Server,
  CheckCircle2,
} from "lucide-react";
import { CodeBlock } from "@/components/api-docs/CodeBlock";
import { EndpointCard } from "@/components/api-docs/EndpointCard";

export default function AdminApiDocs() {
  const [activeExample, setActiveExample] = useState<"javascript" | "python" | "php" | "curl">("javascript");
  
  // Custom subdomain for API
  const baseUrl = "https://api.rexamart.com";
  const apiEndpoint = `${baseUrl}/orders`;
  const batchEndpoint = `${baseUrl}/orders/batch`;
  const afaEndpoint = `${baseUrl}/orders/afa`;
  const statusEndpoint = `${baseUrl}/orders/status/{order_id}`;
  const balanceEndpoint = `${baseUrl}/orders/balance`;

  const requestHeaders = `Content-Type: application/json
X-API-Key: adk_your_admin_api_key_here
X-Idempotency-Key: unique_request_id (optional)`;

  const singleOrderBody = `{
  "phone_number": "0241234567",
  "network": "MTN",
  "plan": "1",
  "reference": "ORDER-001"
}`;

  const singleOrderSuccess = `{
  "success": true,
  "data": {
    "order_id": "550e8400-e29b-41d4-a716-446655440000",
    "transaction_reference": "TXN-123456",
    "status": "pending",
    "message": "Order received and is being processed",
    "remaining_balance": 95.00,
    "key_type": "admin"
  }
}`;

  const singleOrderError = `{
  "success": false,
  "error": "Insufficient balance",
  "error_code": "BAL_001"
}`;

  const batchOrderBody = `{
  "orders": [
    {
      "phone_number": "0241234567",
      "network": "MTN",
      "plan": "1",
      "reference": "BATCH-001-1"
    },
    {
      "phone_number": "0551234567",
      "network": "Telecel",
      "plan": "2",
      "reference": "BATCH-001-2"
    }
  ]
}`;

  const batchOrderSuccess = `{
  "success": true,
  "data": {
    "total": 2,
    "successful": 2,
    "failed": 0,
    "total_amount": 12.00,
    "remaining_balance": 88.00,
    "key_type": "admin",
    "results": [
      { "index": 0, "success": true, "order_id": "uuid-1", "status": "pending" },
      { "index": 1, "success": true, "order_id": "uuid-2", "status": "pending" }
    ]
  }
}`;

  const statusSuccess = `{
  "success": true,
  "status": "completed",
  "status_code": 2,
  "message": "Order has been successfully delivered",
  "order_id": "550e8400-e29b-41d4-a716-446655440000",
  "reference": "ORDER-001",
  "network": "MTN",
  "plan": "1",
  "phone_number": "0241234567",
  "amount": 5.00,
  "created_at": "2024-01-15T10:30:00Z",
  "key_type": "admin"
}`;

  const balanceSuccess = `{
  "success": true,
  "data": {
    "balance": 150.50,
    "currency": "GHS",
    "key_type": "admin"
  }
}`;

  const afaOrderBody = `{
  "customer_name": "John Doe",
  "customer_phone": "0241234567",
  "region": "Greater Accra",
  "occupation": "Trader",
  "card_type": "gha-card",
  "card_id": "GHA-1234567890"
}`;

  const afaOrderSuccess = `{
  "success": true,
  "data": {
    "afa_order_id": "uuid-here",
    "transaction_id": "uuid-here",
    "reference": "AFA-API-GHA1234567890-1234567890",
    "customer_name": "John Doe",
    "customer_phone": "0241234567",
    "card_type": "gha-card",
    "card_id": "GHA-1234567890",
    "region": "Greater Accra",
    "amount": 5.00,
    "commission": 0,
    "status": "pending",
    "message": "AFA registration submitted successfully",
    "remaining_balance": 95.00,
    "key_type": "admin"
  }
}`;

  const jsExample = `// JavaScript / Node.js
const placeOrder = async () => {
  const response = await fetch('${apiEndpoint}', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': 'adk_your_admin_api_key_here',
      'X-Idempotency-Key': 'unique-request-id-123'
    },
    body: JSON.stringify({
      phone_number: '0241234567',
      network: 'MTN',
      plan: '1',
      reference: 'ORDER-001'
    })
  });

  const data = await response.json();
  
  if (data.success) {
    console.log('Order placed:', data.data.order_id);
    console.log('Remaining balance:', data.data.remaining_balance);
  } else {
    console.error('Error:', data.error);
  }
};

// Check order status
const checkStatus = async (orderId) => {
  const response = await fetch(\`${baseUrl}/orders/status/\${orderId}\`, {
    headers: {
      'X-API-Key': 'adk_your_admin_api_key_here'
    }
  });
  
  return response.json();
};`;

  const pythonExample = `# Python
import requests

API_KEY = "adk_your_admin_api_key_here"
BASE_URL = "${baseUrl}"

def place_order(phone_number, network, plan, reference=None):
    response = requests.post(
        f"{BASE_URL}/orders",
        headers={
            "Content-Type": "application/json",
            "X-API-Key": API_KEY,
            "X-Idempotency-Key": f"order-{reference}"
        },
        json={
            "phone_number": phone_number,
            "network": network,
            "plan": plan,
            "reference": reference
        }
    )
    
    data = response.json()
    
    if data.get("success"):
        print(f"Order placed: {data['data']['order_id']}")
        print(f"Remaining balance: {data['data']['remaining_balance']}")
        return data["data"]
    else:
        raise Exception(data.get("error", "Unknown error"))

def check_status(order_id):
    response = requests.get(
        f"{BASE_URL}/orders/status/{order_id}",
        headers={"X-API-Key": API_KEY}
    )
    return response.json()

def get_balance():
    response = requests.get(
        f"{BASE_URL}/orders/balance",
        headers={"X-API-Key": API_KEY}
    )
    return response.json()

# Usage
order = place_order("0241234567", "MTN", "1", "ORDER-001")
status = check_status(order["order_id"])
balance = get_balance()`;

  const phpExample = `<?php
// PHP

class DataBundleAPI {
    private $apiKey;
    private $baseUrl = "${baseUrl}";
    
    public function __construct($apiKey) {
        $this->apiKey = $apiKey;
    }
    
    public function placeOrder($phoneNumber, $network, $plan, $reference = null) {
        $ch = curl_init($this->baseUrl . "/orders");
        
        $payload = json_encode([
            "phone_number" => $phoneNumber,
            "network" => $network,
            "plan" => $plan,
            "reference" => $reference
        ]);
        
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => [
                "Content-Type: application/json",
                "X-API-Key: " . $this->apiKey,
                "X-Idempotency-Key: order-" . uniqid()
            ]
        ]);
        
        $response = curl_exec($ch);
        curl_close($ch);
        
        return json_decode($response, true);
    }
    
    public function checkStatus($orderId) {
        $ch = curl_init($this->baseUrl . "/orders/status/" . $orderId);
        
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => [
                "X-API-Key: " . $this->apiKey
            ]
        ]);
        
        $response = curl_exec($ch);
        curl_close($ch);
        
        return json_decode($response, true);
    }
    
    public function getBalance() {
        $ch = curl_init($this->baseUrl . "/orders/balance");
        
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => [
                "X-API-Key: " . $this->apiKey
            ]
        ]);
        
        $response = curl_exec($ch);
        curl_close($ch);
        
        return json_decode($response, true);
    }
}

// Usage
$api = new DataBundleAPI("adk_your_admin_api_key_here");
$order = $api->placeOrder("0241234567", "MTN", "1", "ORDER-001");
$status = $api->checkStatus($order["data"]["order_id"]);
$balance = $api->getBalance();
?>`;

  const curlExample = `# Place a single order
curl -X POST "${apiEndpoint}" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: adk_your_admin_api_key_here" \\
  -H "X-Idempotency-Key: unique-request-id-123" \\
  -d '{
    "phone_number": "0241234567",
    "network": "MTN",
    "plan": "1",
    "reference": "ORDER-001"
  }'

# Check order status
curl -X GET "${baseUrl}/orders/status/ORDER-001" \\
  -H "X-API-Key: adk_your_admin_api_key_here"

# Check wallet balance
curl -X GET "${balanceEndpoint}" \\
  -H "X-API-Key: adk_your_admin_api_key_here"

# Place batch orders
curl -X POST "${batchEndpoint}" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: adk_your_admin_api_key_here" \\
  -d '{
    "orders": [
      {"phone_number": "0241234567", "network": "MTN", "plan": "1"},
      {"phone_number": "0551234567", "network": "Telecel", "plan": "2"}
    ]
  }'`;

  const exampleCodes = {
    javascript: jsExample,
    python: pythonExample,
    php: phpExample,
    curl: curlExample,
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-primary to-primary/60 flex items-center justify-center">
              <BookOpen className="h-5 w-5 text-primary-foreground" />
            </div>
            <h1 className="text-3xl font-bold text-foreground">API Documentation</h1>
          </div>
          <p className="text-muted-foreground">
            Complete reference for integrating your external website with the data bundle API
          </p>
        </div>
        <Button asChild>
          <Link to="/api-settings" className="gap-2">
            <Key className="h-4 w-4" />
            Manage API Keys
          </Link>
        </Button>
      </div>

      {/* Quick Reference Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-gradient-to-br from-card to-card/80 border-border/50">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <Globe className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="font-medium">Base URL</p>
                <p className="text-xs text-muted-foreground font-mono">api.rexamart.com</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-card to-card/80 border-border/50">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                <Shield className="h-5 w-5 text-blue-500" />
              </div>
              <div>
                <p className="font-medium">Auth Header</p>
                <p className="text-xs text-muted-foreground font-mono">X-API-Key: adk_...</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-card to-card/80 border-border/50">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-emerald-500/10 flex items-center justify-center">
                <FileJson className="h-5 w-5 text-emerald-500" />
              </div>
              <div>
                <p className="font-medium">Format</p>
                <p className="text-xs text-muted-foreground">JSON (application/json)</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-card to-card/80 border-border/50">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-amber-500/10 flex items-center justify-center">
                <Zap className="h-5 w-5 text-amber-500" />
              </div>
              <div>
                <p className="font-medium">Rate Limit</p>
                <p className="text-xs text-muted-foreground">60 requests/minute</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Setup Instructions */}
      <Card className="border-primary/20 bg-primary/5">
        <CardContent className="pt-6">
          <div className="flex items-start gap-3">
            <Server className="h-5 w-5 text-primary mt-0.5 shrink-0" />
            <div>
              <p className="font-medium text-foreground">API Base URL</p>
              <p className="text-sm text-muted-foreground mt-1">
                Your API is accessible at <code className="text-primary">https://api.rexamart.com</code>. 
                All API requests should be made to this base URL with the appropriate endpoints.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Badge variant="outline">Hostinger</Badge>
                <Badge variant="outline">Cloudflare Workers</Badge>
                <Badge variant="outline">Nginx</Badge>
                <Badge variant="outline">Apache</Badge>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Content Tabs */}
      <Tabs defaultValue="endpoints" className="space-y-6">
        <TabsList className="grid w-full grid-cols-3 lg:w-auto lg:inline-grid">
          <TabsTrigger value="endpoints" className="gap-2">
            <Braces className="h-4 w-4" />
            Endpoints
          </TabsTrigger>
          <TabsTrigger value="examples" className="gap-2">
            <Code2 className="h-4 w-4" />
            Code Examples
          </TabsTrigger>
          <TabsTrigger value="errors" className="gap-2">
            <Terminal className="h-4 w-4" />
            Error Codes
          </TabsTrigger>
        </TabsList>

        {/* Endpoints Tab */}
        <TabsContent value="endpoints" className="space-y-6">
          <EndpointCard
            method="POST"
            endpoint={apiEndpoint}
            title="Place Single Order"
            description="Submit a single data bundle order. The order will be processed using your Admin wallet balance and pricing tier."
            headers={requestHeaders}
            requestBody={singleOrderBody}
            successResponse={singleOrderSuccess}
            errorResponse={singleOrderError}
          />

          <EndpointCard
            method="POST"
            endpoint={batchEndpoint}
            title="Place Batch Orders"
            description="Submit multiple orders in a single request. Maximum 50 orders per batch. Failed orders are reported individually while successful ones are processed."
            headers={requestHeaders}
            requestBody={batchOrderBody}
            successResponse={batchOrderSuccess}
          />

          <EndpointCard
            method="POST"
            endpoint={afaEndpoint}
            title="Place AFA Registration Order"
            description="Submit an AFA (Ghana Card / Voters ID) registration order. Pricing is resolved based on your tier or agent-specific AFA pricing."
            headers={requestHeaders}
            requestBody={afaOrderBody}
            successResponse={afaOrderSuccess}
          />

          {/* Supported Networks & Plans Reference */}
          <Card className="border-primary/20 bg-gradient-to-br from-primary/5 to-transparent">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Globe className="h-5 w-5" />
                Supported Networks & Plans
              </CardTitle>
              <CardDescription>Use these exact network names when placing orders</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-4 bg-amber-500/10 rounded-lg border border-amber-500/20">
                  <div className="flex items-center gap-2 mb-2">
                    <Badge className="bg-amber-500 text-white">MTN</Badge>
                  </div>
                  <p className="text-sm font-medium mb-1">Network Name:</p>
                  <code className="text-xs bg-background px-2 py-1 rounded">"MTN"</code>
                  <p className="text-xs text-muted-foreground mt-2">Plans: 1, 2, 3, 4, 5, 6, 7, 8, 10, 15, 20, 25, 30, 40, 50...</p>
                </div>
                <div className="p-4 bg-red-500/10 rounded-lg border border-red-500/20">
                  <div className="flex items-center gap-2 mb-2">
                    <Badge className="bg-red-500 text-white">Telecel</Badge>
                  </div>
                  <p className="text-sm font-medium mb-1">Network Name:</p>
                  <code className="text-xs bg-background px-2 py-1 rounded">"Telecel"</code>
                  <p className="text-xs text-muted-foreground mt-2">Plans: 1, 2, 3, 4, 5, 6, 7, 8, 10, 15, 20, 25, 30, 50...</p>
                </div>
                <div className="p-4 bg-emerald-500/10 rounded-lg border border-emerald-500/20">
                  <div className="flex items-center gap-2 mb-2">
                    <Badge className="bg-emerald-500 text-white">iShare</Badge>
                  </div>
                  <p className="text-sm font-medium mb-1">Network Name:</p>
                  <code className="text-xs bg-background px-2 py-1 rounded">"iShare"</code>
                  <p className="text-xs text-muted-foreground mt-2">Plans: 1, 2, 3, 5, 10, 15, 20...</p>
                </div>
                <div className="p-4 bg-purple-500/10 rounded-lg border border-purple-500/20">
                  <div className="flex items-center gap-2 mb-2">
                    <Badge className="bg-purple-500 text-white">BigTime</Badge>
                  </div>
                  <p className="text-sm font-medium mb-1">Network Name:</p>
                  <code className="text-xs bg-background px-2 py-1 rounded">"BigTime"</code>
                  <p className="text-xs text-muted-foreground mt-2">Plans: 15, 20, 25, 30, 40, 50, 100, 200...</p>
                </div>
              </div>
              <div className="p-3 bg-muted/50 rounded-lg">
                <p className="text-sm text-muted-foreground">
                  <strong>Note:</strong> The <code className="text-primary">plan</code> parameter is the data size in GB (e.g., <code>"1"</code> for 1GB, <code>"5"</code> for 5GB). 
                  Network names are case-insensitive but we recommend using the exact names shown above.
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Check Order Status - Enhanced */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Badge className="bg-emerald-500 text-white">GET</Badge>
                  <code className="text-sm font-mono">{statusEndpoint}</code>
                </div>
              </div>
              <CardTitle className="mt-3">Check Order Status</CardTitle>
              <CardDescription>
                Check the status of a specific order using the order ID. This is the primary method for checking order status in real-time.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Understanding Order ID */}
              <div className="p-4 bg-blue-500/10 rounded-lg border border-blue-500/20">
                <h4 className="font-semibold text-blue-600 dark:text-blue-400 mb-2">Understanding Order ID</h4>
                <p className="text-sm text-muted-foreground mb-3">
                  The <code className="text-primary">order_id</code> parameter is the same as the <code className="text-primary">order_id</code> returned when you place an order through the Place Order endpoint.
                </p>
                <div className="space-y-2 text-sm">
                  <p className="font-medium">Workflow:</p>
                  <ol className="list-decimal list-inside space-y-1 text-muted-foreground ml-2">
                    <li>Place an order using <code className="text-primary">POST /orders</code></li>
                    <li>Response includes <code className="text-primary">"order_id": "550e8400"</code></li>
                    <li>Store this order_id in your database</li>
                    <li>Use this stored order_id when checking order status</li>
                  </ol>
                </div>
                <div className="mt-3 p-2 bg-background rounded text-xs font-mono">
                  Example: If the order response returns <code>"order_id": "550e8400"</code>, use <code>/orders/status/550e8400</code>
                </div>
              </div>

              {/* Parameters Table */}
              <div>
                <h4 className="font-medium mb-3">Path Parameters</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="text-left py-2 px-3 font-medium">Parameter</th>
                        <th className="text-left py-2 px-3 font-medium">Type</th>
                        <th className="text-left py-2 px-3 font-medium">Required</th>
                        <th className="text-left py-2 px-3 font-medium">Description</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-border">
                        <td className="py-2 px-3 font-mono text-xs">order_id</td>
                        <td className="py-2 px-3">string</td>
                        <td className="py-2 px-3"><Badge variant="destructive" className="text-xs">Yes</Badge></td>
                        <td className="py-2 px-3 text-muted-foreground">The order ID from order placement response OR your custom reference</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Request Headers */}
              <div>
                <h4 className="font-medium mb-3">Request Headers</h4>
                <p className="text-sm text-muted-foreground mb-2">
                  This endpoint accepts GET requests. Include your API key in the header:
                </p>
                <CodeBlock 
                  code={`GET /orders/status/{order_id} HTTP/1.1
Host: api.rexamart.com
X-API-Key: adk_your_admin_api_key_here
Accept: application/json`}
                  language="bash"
                  title="request-headers"
                />
              </div>

              {/* Example Request */}
              <div>
                <h4 className="font-medium mb-3">Example Request</h4>
                <CodeBlock 
                  code={`curl -X GET "https://api.rexamart.com/orders/status/550e8400" \\
  -H "X-API-Key: adk_your_admin_api_key_here"`}
                  language="bash"
                  title="check-status.sh"
                />
              </div>

              {/* Success Response */}
              <div>
                <h4 className="font-medium mb-3">Success Response (200 OK)</h4>
                <CodeBlock code={statusSuccess} language="json" title="response.json" />
              </div>

              {/* Note */}
              <div className="p-3 bg-amber-500/10 rounded-lg border border-amber-500/20">
                <p className="text-sm text-muted-foreground">
                  <strong>💡 Tip:</strong> You can also use your custom <code className="text-primary">reference</code> from the order placement instead of the order_id. 
                  This makes it easier to track orders using your own system's IDs.
                </p>
              </div>
            </CardContent>
          </Card>

          <EndpointCard
            method="GET"
            endpoint={balanceEndpoint}
            title="Check Wallet Balance"
            description="Get your current Admin wallet balance."
            headers={`X-API-Key: adk_your_admin_api_key_here`}
            successResponse={balanceSuccess}
          />

          {/* Status Codes Reference */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5" />
                Status Codes Reference
              </CardTitle>
              <CardDescription>DataBundlesHub-compatible status codes for order tracking</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="p-3 bg-amber-500/10 rounded-lg text-center border border-amber-500/20">
                  <Badge className="bg-amber-500 text-white mb-2">0</Badge>
                  <p className="text-sm font-medium">pending</p>
                  <p className="text-xs text-muted-foreground">Awaiting processing</p>
                </div>
                <div className="p-3 bg-blue-500/10 rounded-lg text-center border border-blue-500/20">
                  <Badge className="bg-blue-500 text-white mb-2">1</Badge>
                  <p className="text-sm font-medium">processing</p>
                  <p className="text-xs text-muted-foreground">Being processed</p>
                </div>
                <div className="p-3 bg-emerald-500/10 rounded-lg text-center border border-emerald-500/20">
                  <Badge className="bg-emerald-500 text-white mb-2">2</Badge>
                  <p className="text-sm font-medium">completed</p>
                  <p className="text-xs text-muted-foreground">Successfully delivered</p>
                </div>
                <div className="p-3 bg-red-500/10 rounded-lg text-center border border-red-500/20">
                  <Badge className="bg-red-500 text-white mb-2">3</Badge>
                  <p className="text-sm font-medium">failed</p>
                  <p className="text-xs text-muted-foreground">Delivery failed</p>
                </div>
                <div className="p-3 bg-purple-500/10 rounded-lg text-center border border-purple-500/20">
                  <Badge className="bg-purple-500 text-white mb-2">4</Badge>
                  <p className="text-sm font-medium">refunded</p>
                  <p className="text-xs text-muted-foreground">Amount refunded</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Code Examples Tab */}
        <TabsContent value="examples" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Code2 className="h-5 w-5" />
                Integration Examples
              </CardTitle>
              <CardDescription>
                Ready-to-use code examples for popular programming languages
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2 flex-wrap">
                {(["javascript", "python", "php", "curl"] as const).map((lang) => (
                  <Button
                    key={lang}
                    variant={activeExample === lang ? "default" : "outline"}
                    size="sm"
                    onClick={() => setActiveExample(lang)}
                    className="capitalize"
                  >
                    {lang === "curl" ? "cURL" : lang}
                  </Button>
                ))}
              </div>
              <CodeBlock
                code={exampleCodes[activeExample]}
                language={activeExample === "curl" ? "bash" : activeExample}
                title={`example.${activeExample === "curl" ? "sh" : activeExample === "javascript" ? "js" : activeExample}`}
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* Error Codes Tab */}
        <TabsContent value="errors" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Error Codes Reference</CardTitle>
              <CardDescription>Complete list of error codes and their meanings</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left py-3 px-4 font-medium">HTTP</th>
                      <th className="text-left py-3 px-4 font-medium">Error Code</th>
                      <th className="text-left py-3 px-4 font-medium">Description</th>
                      <th className="text-left py-3 px-4 font-medium">Resolution</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    <tr>
                      <td className="py-3 px-4"><Badge variant="destructive">401</Badge></td>
                      <td className="py-3 px-4 font-mono text-xs">AUTH_001</td>
                      <td className="py-3 px-4 text-muted-foreground">Invalid or missing API key</td>
                      <td className="py-3 px-4 text-muted-foreground">Check X-API-Key header</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4"><Badge variant="destructive">401</Badge></td>
                      <td className="py-3 px-4 font-mono text-xs">AUTH_002</td>
                      <td className="py-3 px-4 text-muted-foreground">API key expired or revoked</td>
                      <td className="py-3 px-4 text-muted-foreground">Generate a new API key</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4"><Badge variant="destructive">403</Badge></td>
                      <td className="py-3 px-4 font-mono text-xs">AUTH_003</td>
                      <td className="py-3 px-4 text-muted-foreground">IP not whitelisted</td>
                      <td className="py-3 px-4 text-muted-foreground">Add IP to allowed list</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4"><Badge variant="outline">400</Badge></td>
                      <td className="py-3 px-4 font-mono text-xs">REQ_001</td>
                      <td className="py-3 px-4 text-muted-foreground">Missing required parameter</td>
                      <td className="py-3 px-4 text-muted-foreground">Check request body</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4"><Badge variant="outline">400</Badge></td>
                      <td className="py-3 px-4 font-mono text-xs">REQ_002</td>
                      <td className="py-3 px-4 text-muted-foreground">Invalid phone number format</td>
                      <td className="py-3 px-4 text-muted-foreground">Use 10-digit format</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4"><Badge variant="outline">400</Badge></td>
                      <td className="py-3 px-4 font-mono text-xs">REQ_003</td>
                      <td className="py-3 px-4 text-muted-foreground">Invalid network</td>
                      <td className="py-3 px-4 text-muted-foreground">Use MTN, Telecel, or AT</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4"><Badge variant="outline">400</Badge></td>
                      <td className="py-3 px-4 font-mono text-xs">REQ_004</td>
                      <td className="py-3 px-4 text-muted-foreground">Invalid data plan</td>
                      <td className="py-3 px-4 text-muted-foreground">Check available plans</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4"><Badge variant="destructive">402</Badge></td>
                      <td className="py-3 px-4 font-mono text-xs">BAL_001</td>
                      <td className="py-3 px-4 text-muted-foreground">Insufficient wallet balance</td>
                      <td className="py-3 px-4 text-muted-foreground">Top up your wallet</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4"><Badge variant="outline">409</Badge></td>
                      <td className="py-3 px-4 font-mono text-xs">DUP_001</td>
                      <td className="py-3 px-4 text-muted-foreground">Duplicate order (pending exists)</td>
                      <td className="py-3 px-4 text-muted-foreground">Wait for current order</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4"><Badge variant="outline">429</Badge></td>
                      <td className="py-3 px-4 font-mono text-xs">RATE_001</td>
                      <td className="py-3 px-4 text-muted-foreground">Rate limit exceeded</td>
                      <td className="py-3 px-4 text-muted-foreground">Wait and retry</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4"><Badge variant="destructive">503</Badge></td>
                      <td className="py-3 px-4 font-mono text-xs">SVC_001</td>
                      <td className="py-3 px-4 text-muted-foreground">Network temporarily unavailable</td>
                      <td className="py-3 px-4 text-muted-foreground">Retry after some time</td>
                    </tr>
                     <tr>
                       <td className="py-3 px-4"><Badge variant="destructive">404</Badge></td>
                       <td className="py-3 px-4 font-mono text-xs">NOT_001</td>
                       <td className="py-3 px-4 text-muted-foreground">Order not found</td>
                       <td className="py-3 px-4 text-muted-foreground">Check order ID/reference</td>
                     </tr>
                     <tr>
                       <td className="py-3 px-4"><Badge variant="outline">400</Badge></td>
                       <td className="py-3 px-4 font-mono text-xs">AFA_001</td>
                       <td className="py-3 px-4 text-muted-foreground">Missing AFA required fields</td>
                       <td className="py-3 px-4 text-muted-foreground">Include all 6 AFA fields</td>
                     </tr>
                     <tr>
                       <td className="py-3 px-4"><Badge variant="outline">400</Badge></td>
                       <td className="py-3 px-4 font-mono text-xs">AFA_002</td>
                       <td className="py-3 px-4 text-muted-foreground">Invalid card type</td>
                       <td className="py-3 px-4 text-muted-foreground">Use gha-card or voters-id</td>
                     </tr>
                     <tr>
                       <td className="py-3 px-4"><Badge variant="outline">400</Badge></td>
                       <td className="py-3 px-4 font-mono text-xs">AFA_004</td>
                       <td className="py-3 px-4 text-muted-foreground">AFA pricing not configured</td>
                       <td className="py-3 px-4 text-muted-foreground">Contact platform admin</td>
                     </tr>
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

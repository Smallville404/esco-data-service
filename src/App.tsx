import { Toaster } from "@/components/ui/toaster";

import { Toaster as Sonner } from "@/components/ui/sonner";

import { TooltipProvider } from "@/components/ui/tooltip";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import { ThemeProvider } from "next-themes";

import { AuthProvider } from "@/contexts/AuthContext";

import { BrandingProvider } from "@/contexts/BrandingContext";

import { PlatformDefaultsProvider } from "@/contexts/PlatformDefaultsContext";

import { SidebarProvider } from "@/components/ui/sidebar";

import { DashUILayout } from "@/components/layout/DashUILayout";

import Auth from "./pages/Auth";

import Dashboard from "./pages/Dashboard";

import GlobalPricing from "./pages/GlobalPricing";

import UserManagement from "./pages/UserManagement";
import UserScopedOrders from "./pages/UserScopedOrders";
import UserScopedWallet from "./pages/UserScopedWallet";
import UserProfileEdit from "./pages/UserProfileEdit";

import AdminManagement from "./pages/AdminManagement";

import AdminCommissionPayout from "./pages/AdminCommissionPayout";

import Stock from "./pages/Stock";

import WalletPage from "./pages/WalletPage";

import Deposits from "./pages/Deposits";

import History from "./pages/History";

import Purchase from "./pages/Purchase";

import Settings from "./pages/Settings";

import AfaRegistration from "./pages/AfaRegistration";

import StreamingServices from "./pages/StreamingServices";

import StreamingServicesAdmin from "./pages/StreamingServicesAdmin";

import ResultsChecker from "./pages/ResultsChecker";

import MyMarket from "./pages/MyMarket";

import DataPackagesPricing from "./pages/DataPackagesPricing";

import OrderManagement from "./pages/OrderManagement";

import SuperAdminOrderHistory from "./pages/SuperAdminOrderHistory";

import AuditLogs from "./pages/AuditLogs";

import PricingConsole from "./pages/PricingConsole";

import Reconciliation from "./pages/Reconciliation";

import OperationGates from "./pages/OperationGates";

import APISettings from "./pages/APISettings";

import AgentAPIKey from "./pages/AgentAPIKey";

import AgentAPIDocumentation from "./pages/AgentAPIDocumentation";

import AdminApiDocs from "./pages/AdminApiDocs";

import AdminAPIManagement from "./pages/AdminAPIManagement";

import SuperAdminAPIDashboard from "./pages/SuperAdminAPIDashboard";

import Analytics from "./pages/Analytics";

import Support from "./pages/Support";

import AdminAfaOrders from "./pages/AdminAfaOrders";

import PublicStorefront from "./pages/PublicStorefront";

import StorefrontShop from "./pages/StorefrontShop";

import OrderTracking from "./pages/OrderTracking";

import AgentStoreSettings from "./pages/AgentStoreSettings";

import AgentStorefrontStock from "./pages/AgentStorefrontStock";

import AgentStorefrontAnalytics from "./pages/AgentStorefrontAnalytics";

import AgentStorefrontQRCode from "./pages/AgentStorefrontQRCode";

import AdminPromotionCodes from "./pages/AdminPromotionCodes";

import SuperAdminTools from "./pages/SuperAdminTools";

import SuperAdminWallet from "./pages/SuperAdminWallet";

import ExternalAPIManagement from "./pages/ExternalAPIManagement";

import NotFound from "./pages/NotFound";
import StorefrontDomainHome from "./pages/StorefrontDomainHome";
import { isStorefrontHost } from "@/lib/storefrontUrl";

import UserTransactionHistory from "./pages/UserTransactionHistory";

import CheckProfits from "./pages/CheckProfits";

import AdminCheckProfits from "./pages/AdminCheckProfits";

import BulkSms from "./pages/BulkSms";

import InstallApp from "./pages/InstallApp";

import WalletTopups from "./pages/WalletTopups";

import TutorialManagement from "./pages/TutorialManagement";

import Tutorials from "./pages/Tutorials";

import MoolreCronMonitor from "./pages/MoolreCronMonitor";

import PayoutMonitoring from "./pages/PayoutMonitoring";

import WebhookLogs from "./pages/WebhookLogs";

import CommissionReconciliation from "./pages/CommissionReconciliation";

import PendingStorefrontOrders from "./pages/PendingStorefrontOrders";

import BulkActionHistory from "./pages/BulkActionHistory";

import CommissionTracking from "./pages/CommissionTracking";

import CommissionTrackingDetail from "./pages/CommissionTrackingDetail";

import AIAssistant from "./pages/AIAssistant";

import SuperAdminSettings from "./pages/SuperAdminSettings";

import Messages from "./pages/Messages";

import StorefrontPaymentMonitor from "./pages/StorefrontPaymentMonitor";

import PhoneNumberComparison from "./pages/PhoneNumberComparison";

import CommissionBalanceManagement from "./pages/CommissionBalanceManagement";

import SuperAdminManagement from "./pages/SuperAdminManagement";

import WalletBalances from "./pages/WalletBalances";



const queryClient = new QueryClient({

  defaultOptions: {

    queries: {

      refetchOnWindowFocus: false,

      refetchOnReconnect: false,

      refetchIntervalInBackground: false,

      staleTime: 5 * 60 * 1000,

      retry: 1,

    },

  },

});



const App = () => (

  <QueryClientProvider client={queryClient}>

    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>

      <TooltipProvider>

        <Toaster />

        <Sonner />

        <BrowserRouter>

          <AuthProvider>

            <PlatformDefaultsProvider>

            <BrandingProvider>

              <SidebarProvider>

                <Routes>

                {isStorefrontHost() ? (
                  <>
                    <Route path="/" element={<StorefrontDomainHome />} />
                    <Route path="/track" element={<OrderTracking />} />
                    <Route path="/s/:username/shop" element={<StorefrontShop />} />
                    <Route path="/s/:username" element={<PublicStorefront />} />
                    <Route path="/:username/shop" element={<StorefrontShop />} />
                    <Route path="/:username" element={<PublicStorefront />} />
                    <Route path="*" element={<NotFound />} />
                  </>
                ) : (
                  <>
                <Route path="/" element={<Navigate to="/dashboard" replace />} />

                <Route path="/auth" element={<Auth />} />

                <Route path="/s/:username" element={<PublicStorefront />} />

                <Route path="/s/:username/shop" element={<StorefrontShop />} />

                <Route path="/track" element={<OrderTracking />} />

                <Route element={<DashUILayout />}>

              <Route path="/dashboard" element={<Dashboard />} />

              <Route path="/messages" element={<Messages />} />

              <Route path="/pricing" element={<GlobalPricing />} />

              <Route path="/global-pricing" element={<GlobalPricing />} />

              <Route path="/user-management" element={<UserManagement />} />
              <Route path="/user-management/:userId/orders" element={<UserScopedOrders />} />
              <Route path="/user-management/:userId/wallet" element={<UserScopedWallet />} />
              <Route path="/user-management/:userId/profile" element={<UserProfileEdit />} />

              <Route path="/admin-wallets" element={<AdminManagement />} />

              <Route path="/data-packages-pricing" element={<DataPackagesPricing />} />

              <Route path="/orders" element={<OrderManagement />} />

              <Route path="/order-history" element={<SuperAdminOrderHistory />} />

              <Route path="/analytics" element={<Analytics />} />

              <Route path="/promotion-codes" element={<AdminPromotionCodes />} />

              <Route path="/admin-afa-orders" element={<AdminAfaOrders />} />

              <Route path="/streaming-services-admin" element={<StreamingServicesAdmin />} />

              <Route path="/super-admin-tools" element={<SuperAdminTools />} />

              <Route path="/super-admin-settings" element={<SuperAdminSettings />} />

              <Route path="/super-admin-wallet" element={<SuperAdminWallet />} />

              <Route path="/user-transactions/:userId" element={<UserTransactionHistory />} />

              <Route path="/pricing-console" element={<PricingConsole />} />

              <Route path="/reconciliation" element={<Reconciliation />} />

              <Route path="/operation-gates" element={<OperationGates />} />

              <Route path="/external-api-management" element={<ExternalAPIManagement />} />

              <Route path="/check-profits" element={<CheckProfits />} />

              <Route path="/bulk-sms" element={<BulkSms />} />

              <Route path="/wallet-topups" element={<WalletTopups />} />

              <Route path="/moolre-cron-monitor" element={<MoolreCronMonitor />} />

              <Route path="/payout-monitoring" element={<PayoutMonitoring />} />

              <Route path="/tutorial-management" element={<TutorialManagement />} />

              <Route path="/webhook-logs" element={<WebhookLogs />} />

              <Route path="/commission-reconciliation" element={<CommissionReconciliation />} />

              <Route path="/pending-storefront-orders" element={<PendingStorefrontOrders />} />

              <Route path="/bulk-action-history" element={<BulkActionHistory />} />

              <Route path="/commission-tracking" element={<CommissionTracking />} />

              <Route path="/phone-comparison" element={<PhoneNumberComparison />} />

              <Route path="/commission-balances" element={<CommissionBalanceManagement />} />

              <Route path="/super-admin-management" element={<SuperAdminManagement />} />

              <Route path="/wallet-balances" element={<WalletBalances />} />

              <Route path="/commission-tracking/:userId" element={<CommissionTrackingDetail />} />

              <Route path="/deposits" element={<Deposits />} />

              <Route path="/stock" element={<Stock />} />

              <Route path="/admin-check-profits" element={<AdminCheckProfits />} />

              <Route path="/admin-commissions" element={<AdminCommissionPayout />} />

              <Route path="/wallet" element={<WalletPage />} />

              <Route path="/history" element={<History />} />

              <Route path="/purchase" element={<Purchase />} />

              <Route path="/my-storefront" element={<AgentStoreSettings />} />

              <Route path="/my-storefront/stock" element={<AgentStorefrontStock />} />

              <Route path="/my-storefront/analytics" element={<AgentStorefrontAnalytics />} />

              <Route path="/my-storefront/qrcode" element={<AgentStorefrontQRCode />} />

              <Route path="/my-storefront/products" element={<MyMarket />} />

              <Route path="/my-market" element={<Navigate to="/my-storefront/products" replace />} />

              <Route path="/storefront-payments" element={<StorefrontPaymentMonitor />} />

              <Route path="/afa-registration" element={<AfaRegistration />} />

              <Route path="/products/afa" element={<AfaRegistration />} />

              <Route path="/streaming-services" element={<StreamingServices />} />

              <Route path="/products/streaming" element={<StreamingServices />} />

              <Route path="/results-checker" element={<ResultsChecker />} />

              <Route path="/products/results" element={<ResultsChecker />} />

              <Route path="/settings" element={<Settings />} />

              <Route path="/audit-logs" element={<AuditLogs />} />

              <Route path="/api-settings" element={<APISettings />} />

              <Route path="/api-key" element={<AgentAPIKey />} />

              <Route path="/api-docs" element={<AgentAPIDocumentation />} />

              <Route path="/admin-api-docs" element={<AdminApiDocs />} />

              <Route path="/api-management" element={<AdminAPIManagement />} />

              <Route path="/api-dashboard" element={<SuperAdminAPIDashboard />} />

              <Route path="/support" element={<Support />} />

              <Route path="/install-app" element={<InstallApp />} />

              <Route path="/tutorials" element={<Tutorials />} />

              <Route path="/ai-assistant" element={<AIAssistant />} />

            </Route>

              <Route path="*" element={<NotFound />} />

                  </>
                )}

              </Routes>

              </SidebarProvider>

            </BrandingProvider>

            </PlatformDefaultsProvider>

          </AuthProvider>

        </BrowserRouter>

      </TooltipProvider>

    </ThemeProvider>

  </QueryClientProvider>

);



export default App;



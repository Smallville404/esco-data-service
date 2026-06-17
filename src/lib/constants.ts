// Shared constants across the application

// Admin pricing tiers (Super Admin -> Admin relationship)
// These tiers match the DataPackagesPricing page roles
export const ADMIN_PRICING_TIERS = [
  { value: "master", label: "Master", description: "Top-tier admins with best pricing", color: "bg-amber-500/10 text-amber-600" },
  { value: "super_dealer", label: "Super Dealer", description: "Elite dealer tier", color: "bg-rose-500/10 text-rose-600" },
  { value: "premium", label: "Premium", description: "Premium admin tier", color: "bg-emerald-500/10 text-emerald-600" },
  { value: "super_agent", label: "Super Agent", description: "Enhanced agent tier", color: "bg-cyan-500/10 text-cyan-600" },
  { value: "vip_member", label: "VIP Member", description: "VIP membership tier", color: "bg-violet-500/10 text-violet-600" },
  { value: "agent", label: "Agent", description: "Standard admin pricing tier", color: "bg-blue-500/10 text-blue-600" },
  { value: "dealer", label: "Dealer", description: "Dealer level admin pricing", color: "bg-purple-500/10 text-purple-600" },
  { value: "customer", label: "Customer", description: "Default admin pricing tier", color: "bg-gray-500/10 text-gray-600" },
] as const;

export type AdminPricingTier = typeof ADMIN_PRICING_TIERS[number]["value"];

// Agent pricing tiers (Admin -> Agent relationship)
export const AGENT_PRICING_TIERS = [
  { value: "subscriber", label: "Subscriber", description: "Regular subscribers with standard pricing", color: "bg-blue-500/10 text-blue-600" },
  { value: "wholesaler", label: "Wholesaler", description: "Bulk buyers with discounted rates", color: "bg-purple-500/10 text-purple-600" },
  { value: "customer", label: "Customer", description: "Default agent pricing tier", color: "bg-gray-500/10 text-gray-600" },
] as const;

export type AgentPricingTier = typeof AGENT_PRICING_TIERS[number]["value"];

// Legacy alias - keeping for backward compatibility
export const PRICING_TIERS = AGENT_PRICING_TIERS;
export type PricingTier = AgentPricingTier;

// Role options for user management
export const ROLE_OPTIONS = [
  { value: "admin", label: "User", color: "bg-blue-500/10 text-blue-600" },
  { value: "super_admin", label: "Super Admin", color: "bg-amber-500/10 text-amber-600" },
] as const;

export type AppRole = typeof ROLE_OPTIONS[number]["value"];

// Network configuration
export const NETWORK_CONFIG = {
  mtn: { label: "MTN", color: "bg-mtn", textColor: "text-mtn" },
  telecel: { label: "Telecel", color: "bg-telecel", textColor: "text-telecel" },
  ishare: { label: "AT Ishare", color: "bg-airteltigo", textColor: "text-airteltigo" },
  bigtime: { label: "AT Bigtime", color: "bg-airteltigo", textColor: "text-airteltigo" },
} as const;

export type NetworkKey = keyof typeof NETWORK_CONFIG;

// Ghana regions for AFA registration
export const GHANA_REGIONS = [
  'Ahafo', 'Ashanti', 'Bono', 'Bono East', 'Central', 'Eastern', 
  'Greater Accra', 'North East', 'Northern', 'Oti', 'Savannah', 
  'Upper East', 'Upper West', 'Volta', 'Western', 'Western North'
] as const;

// Helper to get tier badge info based on role type
export const getTierInfo = (tier: string | null, isAdmin: boolean) => {
  const tiers = isAdmin ? ADMIN_PRICING_TIERS : AGENT_PRICING_TIERS;
  const defaultTier = tiers.find(t => t.value === "customer") || tiers[tiers.length - 1];
  return tiers.find(t => t.value === tier) || defaultTier;
};

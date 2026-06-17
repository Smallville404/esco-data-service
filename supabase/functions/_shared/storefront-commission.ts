/**
 * Shared storefront data-bundle commission resolution (matches storefront-webhook logic).
 */

export type StorefrontCommissionResult = {
  commission: number;
  ownerCostPrice: number;
  adminCommission: number;
  grandparentId?: string;
  grandparentCommission?: number;
};

export async function resolveStorefrontDataBundleCommission(
  supabase: any,
  params: {
    agentId: string;
    planId: string;
    paidPrice: number;
    networkName: string;
    owner: {
      pricing_tier?: string | null;
      parent_id?: string | null;
      role?: string | null;
    } | null;
    planBasePrice?: number;
  },
): Promise<StorefrontCommissionResult> {
  const { agentId, planId, paidPrice, networkName, owner, planBasePrice = 0 } = params;
  const isAdminStorefront = owner?.role === "admin" || owner?.role === "super_admin";
  const isMtnNetwork = networkName.toLowerCase().includes("mtn");

  let ownerCostPrice = paidPrice;
  let adminCommission = 0;
  let grandparentId: string | undefined;
  let grandparentCommission = 0;

  if (isAdminStorefront) {
    if (owner?.pricing_tier && planId) {
      if (isMtnNetwork) {
        const { data: effectivePrice } = await supabase.rpc("get_effective_mtn_price", {
          p_plan_id: planId,
          p_pricing_tier: owner.pricing_tier,
        });
        ownerCostPrice = effectivePrice ?? planBasePrice ?? paidPrice;
      } else {
        const { data: tierPricing } = await supabase
          .from("data_plan_tier_pricing")
          .select("price")
          .eq("plan_id", planId)
          .eq("pricing_tier", owner.pricing_tier)
          .maybeSingle();
        ownerCostPrice = tierPricing?.price ?? planBasePrice ?? paidPrice;
      }
    }
    return {
      commission: Math.max(0, paidPrice - ownerCostPrice),
      ownerCostPrice,
      adminCommission: 0,
    };
  }

  if (!owner?.parent_id) {
    return { commission: 0, ownerCostPrice: paidPrice, adminCommission: 0 };
  }

  const { data: parentProfile } = await supabase
    .from("profiles")
    .select("pricing_tier, parent_id, role")
    .eq("id", owner.parent_id)
    .maybeSingle();

  const isSubAgent = parentProfile?.role === "agent";

  if (isSubAgent) {
    const subAgentTier = owner.pricing_tier || "subscriber";

    const { data: subAgentPricingFromParent } = await supabase
      .from("agent_pricing")
      .select("agent_price")
      .eq("plan_id", planId)
      .eq("admin_id", owner.parent_id)
      .eq("pricing_tier", subAgentTier)
      .maybeSingle();

    if (subAgentPricingFromParent?.agent_price) {
      ownerCostPrice = subAgentPricingFromParent.agent_price;
    } else {
      const gpId = parentProfile?.parent_id;
      if (gpId) {
        const { data: gpAgentPricing } = await supabase
          .from("agent_pricing")
          .select("agent_price")
          .eq("plan_id", planId)
          .eq("admin_id", gpId)
          .eq("pricing_tier", subAgentTier)
          .maybeSingle();
        ownerCostPrice = gpAgentPricing?.agent_price ?? planBasePrice ?? paidPrice;
      } else {
        ownerCostPrice = planBasePrice ?? paidPrice;
      }
    }

    const parentTier = parentProfile?.pricing_tier || "subscriber";
    const gpAdminId = parentProfile?.parent_id;
    if (gpAdminId) {
      const { data: grandparentProfile } = await supabase
        .from("profiles")
        .select("pricing_tier")
        .eq("id", gpAdminId)
        .maybeSingle();

      const { data: parentAgentPricing } = await supabase
        .from("agent_pricing")
        .select("agent_price")
        .eq("plan_id", planId)
        .eq("admin_id", gpAdminId)
        .eq("pricing_tier", parentTier)
        .maybeSingle();

      let parentAgentCost = parentAgentPricing?.agent_price;
      if (!parentAgentCost) {
        const { data: gpTierPricing } = await supabase
          .from("data_plan_tier_pricing")
          .select("price")
          .eq("plan_id", planId)
          .eq("pricing_tier", parentTier)
          .maybeSingle();
        parentAgentCost = gpTierPricing?.price ?? 0;
      }

      adminCommission = Math.max(0, ownerCostPrice - (parentAgentCost || 0));

      const gpTier = grandparentProfile?.pricing_tier || "customer";
      const { data: gpCostPricing } = await supabase
        .from("data_plan_tier_pricing")
        .select("price")
        .eq("plan_id", planId)
        .eq("pricing_tier", gpTier)
        .maybeSingle();
      const grandparentCost = gpCostPricing?.price ?? 0;
      grandparentId = gpAdminId;
      grandparentCommission = Math.max(0, (parentAgentCost || 0) - grandparentCost);
    }
  } else {
    const agentTier = owner.pricing_tier || "subscriber";
    const parentTierForAdmin = parentProfile?.pricing_tier || "customer";

    const { data: agentPricingRow } = await supabase
      .from("agent_pricing")
      .select("agent_price")
      .eq("plan_id", planId)
      .eq("admin_id", owner.parent_id)
      .eq("pricing_tier", agentTier)
      .maybeSingle();

    let agentCost = agentPricingRow?.agent_price;
    if (!agentCost) {
      const { data: legacyPricing } = await supabase
        .from("agent_pricing")
        .select("agent_price")
        .eq("admin_id", owner.parent_id)
        .eq("plan_id", planId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      agentCost = legacyPricing?.agent_price;
    }
    if (!agentCost && isMtnNetwork) {
      const { data: effectivePrice } = await supabase.rpc("get_effective_mtn_price", {
        p_plan_id: planId,
        p_pricing_tier: agentTier,
      });
      agentCost = effectivePrice ?? undefined;
    }
    if (!agentCost) {
      const { data: agentTierPricing } = await supabase
        .from("data_plan_tier_pricing")
        .select("price")
        .eq("plan_id", planId)
        .eq("pricing_tier", agentTier)
        .maybeSingle();
      agentCost = agentTierPricing?.price;
    }

    ownerCostPrice = agentCost ?? planBasePrice ?? paidPrice;

    if (isMtnNetwork) {
      const { data: effectiveAdminCost } = await supabase.rpc("get_effective_mtn_price", {
        p_plan_id: planId,
        p_pricing_tier: parentTierForAdmin,
      });
      adminCommission = Math.max(0, ownerCostPrice - (effectiveAdminCost ?? 0));
    } else {
      const { data: adminCostPricing } = await supabase
        .from("data_plan_tier_pricing")
        .select("price")
        .eq("plan_id", planId)
        .eq("pricing_tier", parentTierForAdmin)
        .maybeSingle();
      adminCommission = Math.max(0, ownerCostPrice - (adminCostPricing?.price ?? 0));
    }
  }

  const commission = Math.max(0, paidPrice - ownerCostPrice);
  return {
    commission,
    ownerCostPrice,
    adminCommission,
    grandparentId,
    grandparentCommission,
  };
}

/** When pricing lookup returns 0 but a fulfillment tx exists, derive margin from sell price vs cost. */
export async function fallbackStorefrontCommissionFromFulfillment(
  supabase: any,
  order: {
    id: string;
    amount: number;
    payment_reference?: string | null;
    order_type: string;
  },
  resolvedCommission: number,
): Promise<number> {
  if (resolvedCommission > 0 || order.order_type !== "data_bundle") {
    return resolvedCommission;
  }

  const paidPrice = Number(order.amount);
  if (!Number.isFinite(paidPrice) || paidPrice <= 0) return 0;

  const { data: fulfillmentTx } = await supabase
    .from("transactions")
    .select("amount")
    .eq("source", "storefront")
    .eq("type", "purchase")
    .or(
      `related_order_id.eq.${order.id},reference.eq.${order.payment_reference || "none"}`,
    )
    .maybeSingle();

  const cost = Number(fulfillmentTx?.amount ?? 0);
  if (cost > 0 && paidPrice > cost + 0.001) {
    const derived = Math.round((paidPrice - cost) * 100) / 100;
    console.log(
      `[commission-fallback] order ${order.id}: paid=${paidPrice}, cost=${cost}, commission=${derived}`,
    );
    return derived;
  }

  return resolvedCommission;
}

export type CreditCommissionResult = {
  data: { success?: boolean; already_processed?: boolean; transaction_id?: string } | null;
  error: { message: string } | null;
};

/**
 * Credit storefront commission via atomic DB RPC (service role).
 */
export async function creditStorefrontCommission(
  supabase: any,
  userId: string,
  amount: number,
  reference: string,
): Promise<CreditCommissionResult> {
  if (amount <= 0) {
    return { data: { success: true, already_processed: true }, error: null };
  }

  const { data, error } = await supabase.rpc("credit_wallet_commission", {
    p_user_id: userId,
    p_amount: amount,
    p_reference: reference,
  });

  if (error) {
    return { data: null, error: { message: error.message } };
  }

  const parsed = typeof data === "string" ? JSON.parse(data) : data;
  if (parsed?.already_processed) {
    return { data: { success: true, already_processed: true }, error: null };
  }

  if (!parsed?.success) {
    return { data: null, error: { message: parsed?.error || "Commission credit failed" } };
  }

  return {
    data: { success: true, transaction_id: parsed?.transaction_id },
    error: null,
  };
}

export async function hasStorefrontAgentCommission(
  supabase: any,
  agentId: string,
  orderId: string,
): Promise<boolean> {
  const commissionRef = `SF_COMM_${orderId}`;
  const { data } = await supabase
    .from("transactions")
    .select("id")
    .eq("user_id", agentId)
    .eq("type", "credit")
    .eq("source", "storefront")
    .eq("reference", commissionRef)
    .maybeSingle();
  return !!data;
}

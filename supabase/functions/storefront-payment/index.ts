import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.38.4"
import { verifyElevatedRole, authFailureResponse } from "../_shared/jwt-auth.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const MOOLRE_API_URL = 'https://api.moolre.com/open/transact/'
const MOOLRE_SMS_URL = 'https://api.moolre.com/open/sms/send'
const PAYSTACK_API_URL = 'https://api.paystack.co'

// Channel mapping based on phone prefix - EXACTLY as in PHP code
const CHANNEL_MAP: Record<string, string> = {
  '024': '13', '054': '13', '055': '13', '053': '13', '025': '13', '059': '13', // MTN
  '020': '6', '050': '6', // Telecel
  '027': '7', '026': '7', '056': '7', '057': '7', // AirtelTigo
}

function getChannelFromPhone(phone: string): string {
  let normalized = phone.replace(/[\s-]/g, '')
  if (normalized.startsWith('233')) {
    normalized = '0' + normalized.substring(3)
  }
  const prefix = normalized.substring(0, 3)
  console.log(`Channel detection - phone: ${phone}, normalized: ${normalized}, prefix: ${prefix}`)
  const channel = CHANNEL_MAP[prefix] ?? '13'
  console.log(`Detected channel: ${channel}`)
  return channel
}

function normalizePhoneTo10Digits(phone: string): string {
  let normalized = phone.replace(/[\s-]/g, '')
  if (normalized.startsWith('233')) {
    normalized = '0' + normalized.substring(3)
  }
  if (!normalized.startsWith('0') && normalized.length === 9) {
    normalized = '0' + normalized
  }
  return normalized
}

function formatPhoneFor233(phone: string): string {
  let normalized = normalizePhoneTo10Digits(phone)
  if (normalized.startsWith('0')) {
    normalized = '233' + normalized.substring(1)
  }
  return normalized
}

function formatAmount(amount: number): string {
  return amount.toFixed(2)
}

const STOREFRONT_PRICE_TOLERANCE = 0.01

function pricesMatch(clientAmount: number, expectedPrice: number): boolean {
  return Math.abs(clientAmount - expectedPrice) <= STOREFRONT_PRICE_TOLERANCE
}

function sizeGbMatch(a: number, b: number): boolean {
  return Math.abs(Number(a) - Number(b)) < 0.001
}

function networkNamesMatch(a: string, b: string): boolean {
  const na = a.toLowerCase().replace(/\s+/g, '')
  const nb = b.toLowerCase().replace(/\s+/g, '')
  return na === nb || na.includes(nb) || nb.includes(na)
}

function extractExamType(productDetails: unknown): string | null {
  if (!productDetails) return null
  const raw = productDetails as Record<string, unknown> | Record<string, unknown>[]
  const item = Array.isArray(raw) ? raw[0] : raw
  if (!item || typeof item !== 'object') return null
  const record = item as Record<string, unknown>
  const details = (record.details || record) as Record<string, unknown>
  const examType = details.examType || details.exam_type || record.examType || record.exam_type
  return examType ? String(examType).toUpperCase() : null
}

type StorefrontPricingRow = {
  plan_id: string
  price: number
  network_name: string
  size_gb: number
  is_active?: boolean
}

async function getDataBundlePricingRows(
  supabaseAdmin: ReturnType<typeof createClient>,
  agentId: string,
): Promise<StorefrontPricingRow[]> {
  const { data: rpcRows } = await supabaseAdmin.rpc('get_storefront_pricing', { p_agent_id: agentId })
  if (rpcRows?.length) {
    return rpcRows as StorefrontPricingRow[]
  }

  const { data: isSundayActive } = await supabaseAdmin.rpc('is_sunday_pricing_active')
  const useSundayPricing = isSundayActive === true

  const { data: storePricing } = await supabaseAdmin
    .from('agent_store_pricing')
    .select(`
      plan_id,
      price,
      is_active,
      plan:data_plans!inner(
        id,
        size_gb,
        is_active,
        network:networks!inner(id, name, logo_url, is_active)
      )
    `)
    .eq('agent_id', agentId)
    .eq('is_active', true)

  if (!storePricing?.length) return []

  const planIds = storePricing.map((row) => row.plan_id)
  const { data: sundayPricing } = await supabaseAdmin
    .from('agent_store_sunday_pricing')
    .select('plan_id, sunday_price')
    .eq('agent_id', agentId)
    .eq('is_active', true)
    .in('plan_id', planIds)

  const sundayMap = new Map(
    (sundayPricing || []).map((row) => [row.plan_id, Number(row.sunday_price)]),
  )

  return storePricing
    .filter((row) => {
      const plan = row.plan as { is_active?: boolean; network?: { is_active?: boolean } } | null
      return plan?.is_active && plan?.network?.is_active
    })
    .map((row) => {
      const plan = row.plan as {
        size_gb: number
        network: { id: string; name: string; logo_url: string | null }
      }
      const sundayPrice = sundayMap.get(row.plan_id)
      const price =
        useSundayPricing && sundayPrice != null && sundayPrice > 0
          ? sundayPrice
          : Number(row.price)

      return {
        plan_id: row.plan_id,
        price,
        network_id: plan.network.id,
        network_name: plan.network.name,
        network_logo_url: plan.network.logo_url,
        size_gb: plan.size_gb,
        is_active: row.is_active,
      } as StorefrontPricingRow
    })
}

async function resolveExpectedStorefrontPrice(
  supabaseAdmin: ReturnType<typeof createClient>,
  agentId: string,
  orderType: string,
  productDetails: unknown,
): Promise<{ price: number } | { error: string; errorCode: string }> {
  const { data: storeOwner, error: ownerError } = await supabaseAdmin
    .from('profiles')
    .select('id, store_is_active, role')
    .eq('id', agentId)
    .maybeSingle()

  if (ownerError || !storeOwner) {
    return { error: 'Store not found', errorCode: 'INVALID_AGENT' }
  }

  if (storeOwner.store_is_active === false) {
    return { error: 'This store is not active', errorCode: 'STORE_INACTIVE' }
  }

  if (orderType === 'data_bundle') {
    const { planId, networkName, sizeGb } = extractProductDetails(productDetails)
    const pricingRows = await getDataBundlePricingRows(supabaseAdmin, agentId)

    let matched: StorefrontPricingRow | undefined
    if (planId) {
      matched = pricingRows.find((row) => row.plan_id === planId)
    }
    if (!matched && networkName && sizeGb != null) {
      matched = pricingRows.find(
        (row) =>
          sizeGbMatch(row.size_gb, Number(sizeGb)) &&
          networkNamesMatch(row.network_name, networkName),
      )
    }

    if (!matched?.price || Number(matched.price) <= 0) {
      return { error: 'Product not available at this store', errorCode: 'PRICE_NOT_FOUND' }
    }

    return { price: Number(matched.price) }
  }

  if (orderType === 'afa' || orderType === 'afa_registration') {
    const { data: afaRows, error: afaError } = await supabaseAdmin.rpc('get_storefront_afa_pricing', {
      p_agent_id: agentId,
    })

    if (afaError) {
      console.error('Failed to resolve AFA storefront price:', afaError)
      return { error: 'Unable to verify AFA price', errorCode: 'PRICE_LOOKUP_FAILED' }
    }

    const afaPrice = afaRows?.[0]?.price
    if (!afaPrice || Number(afaPrice) <= 0) {
      return { error: 'AFA registration is not available at this store', errorCode: 'PRICE_NOT_FOUND' }
    }

    return { price: Number(afaPrice) }
  }

  if (orderType === 'result_checker') {
    const examType = extractExamType(productDetails)
    if (!examType || !['WASSCE', 'BECE'].includes(examType)) {
      return { error: 'Valid exam type is required', errorCode: 'MISSING_EXAM_TYPE' }
    }

    const { data: checkerRows, error: checkerError } = await supabaseAdmin.rpc(
      'get_storefront_checker_pricing',
      { p_agent_id: agentId },
    )

    if (checkerError) {
      console.error('Failed to resolve checker storefront price:', checkerError)
      return { error: 'Unable to verify checker price', errorCode: 'PRICE_LOOKUP_FAILED' }
    }

    const checker = checkerRows?.[0]
    if (!checker) {
      return { error: 'Result checker is not available at this store', errorCode: 'PRICE_NOT_FOUND' }
    }

    const isWassce = examType === 'WASSCE'
    const isActive = isWassce ? checker.is_wassce_active : checker.is_bece_active
    const price = Number(isWassce ? checker.wassce_price : checker.bece_price)

    if (!isActive || !Number.isFinite(price) || price <= 0) {
      return { error: `${examType} checker is not available at this store`, errorCode: 'PRODUCT_UNAVAILABLE' }
    }

    return { price }
  }

  return { error: 'Unsupported order type', errorCode: 'INVALID_ORDER_TYPE' }
}

function extractCheckerFulfillment(productDetails: unknown): Record<string, string> {
  if (!productDetails) return {}
  const rawPD = productDetails as Record<string, unknown> | Record<string, unknown>[]
  const pd = Array.isArray(rawPD)
    ? ((rawPD[0] as Record<string, unknown>)?.details || rawPD[0] || {}) as Record<string, unknown>
    : (rawPD as Record<string, unknown>)
  if (!pd.pin) return {}
  return {
    checkerPin: String(pd.pin),
    checkerSerial: String(pd.serial_number || ''),
    examType: String(pd.examType || pd.exam_type || ''),
  }
}

async function triggerStorefrontFulfillment(
  supabaseUrl: string,
  serviceRoleKey: string,
  orderId: string,
): Promise<void> {
  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/verify-storefront-payments`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceRoleKey}`,
        apikey: serviceRoleKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ensureFulfillment: true, orderId }),
    });
    const payload = await response.json().catch(() => ({}));
    console.log(`Ensured storefront fulfillment for ${orderId}:`, response.status, payload);
  } catch (error) {
    console.error(`Failed to ensure storefront fulfillment for ${orderId}:`, error);
  }
}

/** Create storefront order from a paid intent and run fulfillment + commission. */
async function ensureStorefrontOrderFromPaidIntent(
  supabaseAdmin: ReturnType<typeof createClient>,
  supabaseUrl: string,
  serviceRoleKey: string,
  externalRef: string,
  transactionId?: string,
): Promise<{ orderId: string | null; created: boolean }> {
  const { data: existingOrder } = await supabaseAdmin
    .from('storefront_orders')
    .select('id')
    .eq('payment_reference', externalRef)
    .maybeSingle()

  if (existingOrder) {
    await triggerStorefrontFulfillment(supabaseUrl, serviceRoleKey, existingOrder.id)
    return { orderId: existingOrder.id, created: false }
  }

  const { data: intent } = await supabaseAdmin
    .from('storefront_payment_intents')
    .select('*')
    .eq('payment_reference', externalRef)
    .maybeSingle()

  if (!intent) {
    console.warn(`ensureStorefrontOrderFromPaidIntent: no intent for ref ${externalRef}`)
    return { orderId: null, created: false }
  }

  if (intent.payment_status !== 'paid') {
    console.warn(`ensureStorefrontOrderFromPaidIntent: intent ${intent.id} status=${intent.payment_status}`)
    return { orderId: null, created: false }
  }

  const txId = transactionId || intent.moolre_transaction_id || `PAYSTACK_${Date.now()}`

  const { data: newOrder, error: orderError } = await supabaseAdmin
    .from('storefront_orders')
    .insert({
      agent_id: intent.agent_id,
      customer_phone: intent.customer_phone,
      customer_name: intent.customer_name,
      order_type: intent.order_type,
      product_details: intent.product_details,
      amount: intent.amount,
      status: 'processing',
      payment_status: 'paid',
      payment_reference: intent.payment_reference,
      moolre_transaction_id: txId,
    })
    .select('id')
    .single()

  if (orderError) {
    if (orderError.code === '23505') {
      const { data: concurrentOrder } = await supabaseAdmin
        .from('storefront_orders')
        .select('id')
        .eq('payment_reference', externalRef)
        .maybeSingle()
      if (concurrentOrder) {
        await triggerStorefrontFulfillment(supabaseUrl, serviceRoleKey, concurrentOrder.id)
        return { orderId: concurrentOrder.id, created: false }
      }
    }
    console.error('Failed to create storefront order from paid intent:', orderError)
    return { orderId: null, created: false }
  }

  console.log(`Created storefront order ${newOrder.id} from paid intent ${intent.id}`)
  await triggerStorefrontFulfillment(supabaseUrl, serviceRoleKey, newOrder.id)
  return { orderId: newOrder.id, created: true }
}

function generateSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim()
}

// Generate SHORT external ref for STOREFRONT orders
// Moolre has a character limit on externalref - long refs cause "Transaction not found" errors
// All order metadata is stored in the payment_intent record, not in the ref string
// Format: SF_{8char_hash}_{timestamp} (~20 chars total)
function generateStorefrontExternalRef(_orderData: {
  orderType: 'data_bundle' | 'afa' | 'afa_registration'
  agentId: string
  receiverPhone: string
  payerPhone: string
  bundleValueMB?: number
  amount: number
  networkName?: string
  customerName?: string
  cardId?: string
  cardType?: string
  region?: string
  occupation?: string
}): string {
  const hash = Math.random().toString(36).substring(2, 10)
  const timeStr = Date.now().toString(36) // compact timestamp
  return `SF_${hash}_${timeStr}`
}

// Send SMS via Moolre
async function sendSms(apiKey: string, senderId: string, recipient: string, message: string) {
  try {
    const body = {
      type: 1,
      senderid: senderId,
      messages: [
        {
          recipient: recipient.replace(/[^\d+]/g, ""),
          message,
          ref: `sms-${crypto.randomUUID()}`,
        },
      ],
    };

    console.log(`Sending SMS to ${recipient}: ${message.substring(0, 50)}...`)

    const response = await fetch(MOOLRE_SMS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-VASKEY": apiKey,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const responseText = await response.text();
      console.error("Moolre SMS error:", responseText);
    } else {
      console.log(`SMS sent successfully to ${recipient}`)
    }
  } catch (error) {
    console.error("Failed to send SMS:", error)
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const MOOLRE_API_USER = Deno.env.get('MOOLRE_API_USER')
    const MOOLRE_PUB_KEY = Deno.env.get('MOOLRE_PUB_KEY')
    const MOOLRE_API_KEY = Deno.env.get('MOOLRE_API_KEY')
    const MOOLRE_ACCOUNT_NUMBER = Deno.env.get('MOOLRE_ACCOUNT_NUMBER')
    const MOOLRE_SMS_API_KEY = Deno.env.get('MOOLRE_SMS_API_KEY')
    const MOOLRE_SMS_SENDER_ID = Deno.env.get('MOOLRE_SMS_SENDER_ID') || 'Rexamart GH'
    const PAYSTACK_SECRET_KEY = Deno.env.get('PAYSTACK_SECRET_KEY')
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      console.error('Missing Supabase credentials')
      return new Response(
        JSON.stringify({ 
          success: false, 
          message: 'Database not configured. Please contact support.',
          errorCode: 'DB_CONFIG_ERROR'
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    })

    // Fetch payment gateway setting and Paystack fee percentage
    const { data: gatewaySettings } = await supabaseAdmin
      .from('platform_settings')
      .select('key, value')
      .in('key', ['storefront_payment_gateway', 'paystack_fee_percentage'])
    
    const settingsMap = Object.fromEntries((gatewaySettings || []).map(s => [s.key, s.value]))
    const paymentGateway = (settingsMap['storefront_payment_gateway'] as string) || 'moolre'
    const paystackFeePercentage = parseFloat(String(settingsMap['paystack_fee_percentage'] || '0')) || 0
    console.log(`Using payment gateway: ${paymentGateway}, Paystack fee: ${paystackFeePercentage}%`)

    // Validate gateway credentials
    if (paymentGateway === 'moolre' && (!MOOLRE_API_USER || !MOOLRE_PUB_KEY || !MOOLRE_ACCOUNT_NUMBER)) {
      console.error('Missing Moolre API credentials')
      return new Response(
        JSON.stringify({ 
          success: false, 
          message: 'Moolre payment gateway not configured. Please contact support.',
          errorCode: 'GATEWAY_CONFIG_ERROR'
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (paymentGateway === 'paystack' && !PAYSTACK_SECRET_KEY) {
      console.error('Missing Paystack API credentials')
      return new Response(
        JSON.stringify({ 
          success: false, 
          message: 'Paystack payment gateway not configured. Please contact support.',
          errorCode: 'GATEWAY_CONFIG_ERROR'
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const body = await req.json()
    let { 
      action, 
      phone, 
      amount, 
      externalRef, 
      description,
      agentId,
      storeUsername,
      customerPhone,
      customerName,
      paymentPhone,
      orderType,
      productDetails,
      orderId, // For status checks
      intentId, // For status checks of payment intents
    } = body
    
    console.log(`Storefront payment - action: ${action}`, body)

    // ============================================================
    // CREATE PAYMENT INTENT AND INITIATE PAYMENT
    // This ONLY creates a payment_intent - NO order is created yet!
    // Orders are created by storefront-webhook AFTER payment confirms
    // ============================================================
    if (action === 'create_order_and_pay') {
      console.log('Creating PAYMENT INTENT (not order) and initiating payment...')
      
      let resolvedAgentId = agentId as string | undefined

      if (storeUsername) {
        const normalizedStore = String(storeUsername).toLowerCase().replace(/[^a-z0-9-]/g, '')
        const { data: storeProfile, error: storeProfileError } = await supabaseAdmin
          .from('profiles')
          .select('id')
          .eq('store_username', normalizedStore)
          .maybeSingle()

        if (storeProfileError || !storeProfile?.id) {
          return new Response(
            JSON.stringify({ success: false, message: 'Store not found', errorCode: 'STORE_NOT_FOUND' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          )
        }

        if (resolvedAgentId && resolvedAgentId !== storeProfile.id) {
          return new Response(
            JSON.stringify({ success: false, message: 'Store mismatch', errorCode: 'AGENT_MISMATCH' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          )
        }

        resolvedAgentId = storeProfile.id
      }

      agentId = resolvedAgentId

      if (!agentId) {
        return new Response(
          JSON.stringify({ success: false, message: 'Agent not found', errorCode: 'MISSING_AGENT' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      if (!customerPhone && !paymentPhone) {
        return new Response(
          JSON.stringify({ success: false, message: 'Phone number is required', errorCode: 'MISSING_PHONE' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      if (!orderType || !productDetails) {
        return new Response(
          JSON.stringify({ success: false, message: 'Order details are required', errorCode: 'MISSING_ORDER_DETAILS' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      if (!amount || amount <= 0) {
        return new Response(
          JSON.stringify({ success: false, message: 'Invalid order amount', errorCode: 'INVALID_AMOUNT' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const payer = paymentPhone || customerPhone
      const receiver = customerPhone || paymentPhone
      const payerPhone10 = normalizePhoneTo10Digits(payer)
      const receiverPhone10 = normalizePhoneTo10Digits(receiver)
      
      if (payerPhone10.length !== 10 || receiverPhone10.length !== 10) {
        return new Response(
          JSON.stringify({ success: false, message: 'Invalid phone number format. Must be 10 digits starting with 0.', errorCode: 'INVALID_PHONE' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const clientAmount = parseFloat(amount)
      const expectedPriceResult = await resolveExpectedStorefrontPrice(
        supabaseAdmin,
        agentId,
        orderType,
        productDetails,
      )

      if ('error' in expectedPriceResult) {
        return new Response(
          JSON.stringify({
            success: false,
            message: expectedPriceResult.error,
            errorCode: expectedPriceResult.errorCode,
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        )
      }

      const verifiedAmount = expectedPriceResult.price
      if (!pricesMatch(clientAmount, verifiedAmount)) {
        console.warn(
          `⚠️ STOREFRONT PRICE MISMATCH: agent=${agentId} type=${orderType} client=${clientAmount} expected=${verifiedAmount}`,
        )
        return new Response(
          JSON.stringify({
            success: false,
            message: 'Price has changed. Please refresh the page and try again.',
            errorCode: 'PRICE_MISMATCH',
          }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        )
      }

      // Check for recent pending payment intents from the SAME PAYER phone
      // This prevents duplicate payments when customers click multiple times
      const threeMinutesAgo = new Date(Date.now() - 3 * 60 * 1000).toISOString()
      const { data: recentPendingIntent } = await supabaseAdmin
        .from('storefront_payment_intents')
        .select('id, created_at, payment_reference, payment_status')
        .eq('agent_id', agentId)
        .eq('payer_phone', payerPhone10)
        .eq('payment_status', 'pending')
        .gte('created_at', threeMinutesAgo)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (recentPendingIntent) {
        console.log(`Found recent pending payment intent ${recentPendingIntent.id}, returning existing`)
        return new Response(
          JSON.stringify({ 
            success: true, 
            message: 'Payment prompt already sent! Please check your phone to approve the transaction.',
            reference: recentPendingIntent.payment_reference,
            intentId: recentPendingIntent.id,
            existingIntent: true,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const channel = getChannelFromPhone(payerPhone10)
      
      // Extract product details from array or object format
      let bundleValue = 1
      let networkName = orderType
      let planId: string | null = null
      let cardId: string | null = null
      let cardType: string | null = null
      let region: string | null = null
      let occupation: string | null = null
      
      if (Array.isArray(productDetails) && productDetails.length > 0) {
        const item = productDetails[0]
        const details = item.details || item
        bundleValue = details.sizeGb || details.size_gb || details.bundle_value || item.bundle_value || 1
        networkName = details.networkName || details.network_name || item.networkName || item.network_name || orderType
        planId = details.planId || details.plan_id || null
        cardId = details.cardId || details.card_id || null
        cardType = details.cardType || details.card_type || null
        region = details.region || null
        occupation = details.occupation || null
      } else if (productDetails && typeof productDetails === 'object') {
        bundleValue = productDetails.size_gb || productDetails.sizeGb || productDetails.bundleLabel || productDetails.bundle_value || 1
        networkName = productDetails.network_name || productDetails.networkName || orderType
        planId = productDetails.planId || productDetails.plan_id || null
        cardId = productDetails.cardId || productDetails.card_id || null
        cardType = productDetails.cardType || productDetails.card_type || null
        region = productDetails.region || null
        occupation = productDetails.occupation || null
      }
      
      // Generate WEBHOOK-COMPATIBLE external ref for instant processing
      const isAfa = orderType === 'afa' || orderType === 'afa_registration'
      const bundleSizeMB = Math.round(Number(bundleValue) * 1000) // Convert GB to MB
      
      const paymentExternalRef = generateStorefrontExternalRef({
        orderType: isAfa ? 'afa' : 'data_bundle',
        agentId: agentId,
        receiverPhone: receiverPhone10,
        payerPhone: payerPhone10,
        bundleValueMB: bundleSizeMB,
        amount: verifiedAmount,
        networkName: networkName,
        customerName: customerName || undefined,
        cardId: cardId || undefined,
        cardType: cardType || undefined,
        region: region || undefined,
        occupation: occupation || undefined,
      })

      console.log('Generated WEBHOOK-COMPATIBLE external ref:', paymentExternalRef)

      // ============================================================
      // CREATE PAYMENT INTENT (not order!)
      // Order will be created by webhook AFTER payment confirmation
      // ============================================================
      const { data: paymentIntent, error: intentError } = await supabaseAdmin
        .from('storefront_payment_intents')
        .insert({
          agent_id: agentId,
          customer_phone: receiverPhone10,
          customer_name: customerName || null,
          payer_phone: payerPhone10,
          order_type: orderType,
          product_details: productDetails,
          amount: verifiedAmount,
          payment_reference: paymentExternalRef,
          payment_status: 'pending',
          expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(), // 30 min expiry
        })
        .select()
        .single()

      if (intentError) {
        console.error('Failed to create payment intent:', intentError)
        return new Response(
          JSON.stringify({ 
            success: false, 
            message: 'Failed to initiate payment. Please try again.',
            errorCode: 'INTENT_CREATE_FAILED',
            details: intentError.message
          }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      console.log('Payment intent created successfully:', paymentIntent.id)

      // ============================================================
      // GATEWAY-AWARE PAYMENT INITIATION
      // ============================================================
      if (paymentGateway === 'paystack') {
        // Paystack Charge API - Direct mobile money prompt (no redirect)
        console.log('Initiating Paystack direct mobile money charge...')
        
        // Calculate fee-inclusive amount for Paystack
        const baseAmount = verifiedAmount
        const feeAmount = paystackFeePercentage > 0 ? (baseAmount * paystackFeePercentage / 100) : 0
        const totalAmountWithFee = baseAmount + feeAmount
        console.log(`Paystack fee calculation: base=${baseAmount}, fee=${feeAmount.toFixed(2)} (${paystackFeePercentage}%), total=${totalAmountWithFee.toFixed(2)}`)
        
        // Generate dynamic email for Paystack (format: customer_phone_randomhash@rexamart.com)
        const uniqueHash = Math.random().toString(36).substring(2, 8)
        const dynamicEmail = `customer_${payerPhone10}_${uniqueHash}@rexamart.com`
        
        // Determine mobile money provider based on phone prefix
        let momoProvider = 'mtn' // Default to MTN
        const phonePrefix = payerPhone10.substring(0, 3)
        if (['020', '050'].includes(phonePrefix)) {
          momoProvider = 'vod' // Telecel (formerly Vodafone)
        } else if (['027', '026', '056', '057'].includes(phonePrefix)) {
          momoProvider = 'tgo' // AirtelTigo
        }
        
        console.log(`Mobile money provider detected: ${momoProvider} for prefix ${phonePrefix}`)
        
        // Use Charge API for direct mobile money prompt
        // Charge the fee-inclusive amount (customer pays full amount including fee)
        const paystackChargePayload = {
          email: dynamicEmail,
          amount: Math.round(totalAmountWithFee * 100), // Convert to pesewas (includes fee)
          currency: 'GHS',
          reference: paymentExternalRef,
          mobile_money: {
            phone: payerPhone10,
            provider: momoProvider,
          },
          metadata: {
            agent_id: agentId,
            customer_phone: receiverPhone10,
            payer_phone: payerPhone10,
            order_type: orderType,
            intent_id: paymentIntent.id,
            base_amount: baseAmount,
            fee_amount: feeAmount,
            fee_percentage: paystackFeePercentage,
          },
        }
        
        console.log('Paystack Charge payload:', JSON.stringify(paystackChargePayload))
        
        try {
          const paystackResponse = await fetch(`${PAYSTACK_API_URL}/charge`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${PAYSTACK_SECRET_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(paystackChargePayload),
          })
          
          const paystackData = await paystackResponse.json()
          console.log('Paystack Charge response:', JSON.stringify(paystackData))
          
          // Handle different charge statuses
          // send_otp = OTP sent to phone, pay_offline = USSD prompt sent, pending = waiting for user action
          if (paystackData.status === true) {
            const chargeStatus = paystackData.data?.status
            const displayText = paystackData.data?.display_text || 'Please check your phone to approve the payment'
            
            await supabaseAdmin
              .from('storefront_payment_intents')
              .update({
                moolre_transaction_id: paystackData.data?.reference,
              })
              .eq('id', paymentIntent.id)
            
            // Success - prompt sent to phone or OTP required
            if (chargeStatus === 'send_otp') {
              // MTN Ghana requires OTP submission
              return new Response(
                JSON.stringify({ 
                  success: true, 
                  message: displayText || 'Please enter the OTP sent to your phone.',
                  reference: paymentExternalRef,
                  intentId: paymentIntent.id,
                  gateway: 'paystack',
                  chargeStatus: chargeStatus,
                  requiresOtp: true,
                }),
                { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
              )
            } else if (chargeStatus === 'pay_offline' || chargeStatus === 'pending') {
              // USSD prompt or pending - just poll for completion
              return new Response(
                JSON.stringify({ 
                  success: true, 
                  message: displayText || 'Payment prompt sent! Please check your phone to approve.',
                  reference: paymentExternalRef,
                  intentId: paymentIntent.id,
                  gateway: 'paystack',
                  chargeStatus: chargeStatus,
                }),
                { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
              )
            } else if (chargeStatus === 'success') {
              // Rare: Instant success (might happen with some providers)
              await supabaseAdmin
                .from('storefront_payment_intents')
                .update({
                  payment_status: 'paid',
                  moolre_transaction_id: paystackData.data?.reference,
                })
                .eq('id', paymentIntent.id)

              const { orderId } = await ensureStorefrontOrderFromPaidIntent(
                supabaseAdmin,
                SUPABASE_URL,
                SUPABASE_SERVICE_ROLE_KEY,
                paymentExternalRef,
                paystackData.data?.reference,
              )

              return new Response(
                JSON.stringify({ 
                  success: true, 
                  message: 'Payment successful!',
                  reference: paymentExternalRef,
                  intentId: paymentIntent.id,
                  gateway: 'paystack',
                  chargeStatus: 'success',
                  orderId: orderId || undefined,
                  orderProcessed: !!orderId,
                }),
                { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
              )
            } else if (chargeStatus === 'failed') {
              const errorMsg = paystackData.data?.gateway_response || 'Payment failed'
              await supabaseAdmin
                .from('storefront_payment_intents')
                .update({ payment_status: 'failed' })
                .eq('id', paymentIntent.id)
              
              return new Response(
                JSON.stringify({ 
                  success: false, 
                  message: errorMsg,
                  errorCode: 'PAYMENT_FAILED',
                }),
                { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
              )
            } else {
              // Unknown status - treat as pending
              return new Response(
                JSON.stringify({ 
                  success: true, 
                  message: displayText || 'Payment initiated. Please check your phone.',
                  reference: paymentExternalRef,
                  intentId: paymentIntent.id,
                  gateway: 'paystack',
                  chargeStatus: chargeStatus || 'unknown',
                }),
                { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
              )
            }
          } else {
            // API returned status: false
            const errorMessage = paystackData.message || 'Payment initialization failed'
            console.error('Paystack Charge API error:', errorMessage, paystackData)
            
            await supabaseAdmin
              .from('storefront_payment_intents')
              .update({ payment_status: 'failed' })
              .eq('id', paymentIntent.id)
            
            return new Response(
              JSON.stringify({ 
                success: false, 
                message: errorMessage,
                errorCode: 'PAYSTACK_CHARGE_FAILED',
              }),
              { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          }
        } catch (fetchError: any) {
          console.error('Failed to connect to Paystack API:', fetchError)
          await supabaseAdmin
            .from('storefront_payment_intents')
            .update({ payment_status: 'failed' })
            .eq('id', paymentIntent.id)
          
          return new Response(
            JSON.stringify({ 
              success: false, 
              message: 'Failed to connect to payment gateway. Please try again.',
              errorCode: 'GATEWAY_CONNECTION_FAILED'
            }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
      } else {
        // Moolre payment request (default)
        const requestBody = {
          type: 1,
          channel: channel,
          currency: 'GHS',
          payer: payerPhone10,
          amount: formatAmount(verifiedAmount),
          externalref: paymentExternalRef,
          reference: 'Rexamart Inc',
          accountnumber: MOOLRE_ACCOUNT_NUMBER,
        }
        
        console.log('Moolre API payload:', JSON.stringify(requestBody))
        
        let response
        try {
          response = await fetch(`${MOOLRE_API_URL}payment`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-API-USER': MOOLRE_API_USER,
              'X-API-PUBKEY': MOOLRE_PUB_KEY,
            },
            body: JSON.stringify(requestBody),
          })
        } catch (fetchError: any) {
          console.error('Failed to connect to Moolre API:', fetchError)
          await supabaseAdmin
            .from('storefront_payment_intents')
            .update({ payment_status: 'failed' })
            .eq('id', paymentIntent.id)
          
          return new Response(
            JSON.stringify({ 
              success: false, 
              message: 'Failed to connect to payment gateway. Please check your internet and try again.',
              errorCode: 'GATEWAY_CONNECTION_FAILED'
            }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }

        const responseText = await response.text()
        console.log('Moolre payment raw response:', responseText)
        
        // Handle empty or non-JSON response (prompt likely sent)
        if (!responseText || responseText.trim() === '') {
          console.log('Empty response from Moolre - treating as prompt sent')
          return new Response(
            JSON.stringify({ 
              success: true, 
              message: 'Payment prompt sent! Please check your phone to approve the transaction.',
              reference: paymentExternalRef,
              intentId: paymentIntent.id,
              gateway: 'moolre',
            }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        
        let data
        try {
          data = JSON.parse(responseText)
        } catch (e) {
          console.log('Non-JSON response from Moolre, treating as prompt sent')
          return new Response(
            JSON.stringify({ 
              success: true, 
              message: 'Payment prompt sent! Please check your phone to approve the transaction.',
              reference: paymentExternalRef,
              intentId: paymentIntent.id,
              gateway: 'moolre',
            }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        
        console.log('Moolre payment parsed response:', data)

        if (data.status === 1 || data.code === 'TR099') {
          // Moolre returns transaction ID as data.data (string UUID) not data.data.transactionid
          const moolreTxId = typeof data.data === 'string' ? data.data : (data.data?.transactionid || null)
          console.log('Extracted Moolre transaction ID:', moolreTxId)
          
          await supabaseAdmin
            .from('storefront_payment_intents')
            .update({
              moolre_transaction_id: moolreTxId,
            })
            .eq('id', paymentIntent.id)

          return new Response(
            JSON.stringify({ 
              success: true, 
              message: 'Payment prompt sent! Please check your phone to approve the transaction.',
              reference: paymentExternalRef,
              transactionId: moolreTxId,
              intentId: paymentIntent.id,
              gateway: 'moolre',
            }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        } else {
          const errorMessage = data.message || 'Payment initiation failed'
          await supabaseAdmin
            .from('storefront_payment_intents')
            .update({ payment_status: 'failed' })
            .eq('id', paymentIntent.id)

          return new Response(
            JSON.stringify({ 
              success: false, 
              message: errorMessage,
              errorCode: 'PAYMENT_INIT_FAILED',
              details: data
            }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
      }
    }

    // ============================================================
    // CHECK PAYMENT STATUS
    // If payment confirmed, webhook will have created the order
    // ============================================================
    if (action === 'status') {
      // Determine which gateway to use for status check
      const gateway = body.gateway || paymentGateway
      
      if (gateway === 'paystack') {
        // Paystack status verification
        console.log('Checking Paystack payment status for:', externalRef)
        
        try {
          const verifyResponse = await fetch(`${PAYSTACK_API_URL}/transaction/verify/${encodeURIComponent(externalRef)}`, {
            method: 'GET',
            headers: {
              'Authorization': `Bearer ${PAYSTACK_SECRET_KEY}`,
            },
          })
          
          const verifyData = await verifyResponse.json()
          console.log('Paystack verification response:', JSON.stringify(verifyData))
          
          if (verifyData.status === true && verifyData.data?.status === 'success') {
            // Payment confirmed
            console.log('Paystack payment confirmed')
            
            const paystackTxRef = verifyData.data?.reference || externalRef

            // Update payment intent status
            await supabaseAdmin
              .from('storefront_payment_intents')
              .update({ 
                payment_status: 'paid',
                moolre_transaction_id: paystackTxRef,
              })
              .eq('payment_reference', externalRef)

            const { orderId, created } = await ensureStorefrontOrderFromPaidIntent(
              supabaseAdmin,
              SUPABASE_URL,
              SUPABASE_SERVICE_ROLE_KEY,
              externalRef,
              paystackTxRef,
            )

            const { data: order } = orderId
              ? await supabaseAdmin
                  .from('storefront_orders')
                  .select('id, status, payment_status, product_details')
                  .eq('id', orderId)
                  .maybeSingle()
              : { data: null }

            const checkerFields = extractCheckerFulfillment(order?.product_details)
            return new Response(
              JSON.stringify({ 
                success: true, 
                status: 'completed',
                message: 'Payment successful! Your order is being processed.',
                transactionId: paystackTxRef,
                orderId: orderId || undefined,
                orderProcessed: !!orderId,
                orderCreated: created,
                ...checkerFields,
              }),
              { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          } else if (verifyData.data?.status === 'failed' || verifyData.data?.status === 'abandoned') {
            // Payment failed or abandoned
            await supabaseAdmin
              .from('storefront_payment_intents')
              .update({ payment_status: 'failed' })
              .eq('payment_reference', externalRef)
            
            // Provide friendlier message for abandoned payments
            let friendlyMessage = 'Payment failed or was declined.'
            if (verifyData.data?.status === 'abandoned') {
              friendlyMessage = 'Payment was cancelled. Please try again when ready.'
            } else if (verifyData.data?.gateway_response) {
              friendlyMessage = verifyData.data.gateway_response
            }
            
            return new Response(
              JSON.stringify({ 
                success: false, 
                status: 'failed',
                message: friendlyMessage,
              }),
              { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          } else {
            // Still pending
            return new Response(
              JSON.stringify({ 
                success: true, 
                status: 'pending',
                message: 'Payment is still processing...',
              }),
              { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          }
        } catch (error) {
          console.error('Paystack verification error:', error)
          return new Response(
            JSON.stringify({ 
              success: true, 
              status: 'pending',
              message: 'Checking payment status...',
            }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
      } else {
        // Moolre status check (default)
        
        // FIRST: Check if order already exists in DB (created by webhook)
        // This avoids unnecessary Moolre API calls when the webhook already processed the payment
        const { data: existingOrder } = await supabaseAdmin
          .from('storefront_orders')
          .select('id, status, payment_status, product_details')
          .eq('payment_reference', externalRef)
          .maybeSingle()
        
        if (existingOrder) {
          console.log(`Order ${existingOrder.id} already exists (created by webhook), status: ${existingOrder.status}`)
          
          // Update payment intent status
          await supabaseAdmin
            .from('storefront_payment_intents')
            .update({ payment_status: 'paid' })
            .eq('payment_reference', externalRef)

          await triggerStorefrontFulfillment(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, existingOrder.id)
          
          const checkerFields = extractCheckerFulfillment(existingOrder.product_details)
          return new Response(
            JSON.stringify({ 
              success: true, 
              status: 'completed',
              message: 'Payment successful! Your order is being processed.',
              orderId: existingOrder.id,
              orderProcessed: true,
              ...checkerFields,
            }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        
        // No order yet - check Moolre status
        // First try by external ref (idtype: 1)
        const statusRequestBody = {
          type: 1,
          idtype: 1,
          id: externalRef,
          accountnumber: MOOLRE_ACCOUNT_NUMBER,
        }
        
        console.log('Moolre status request:', JSON.stringify(statusRequestBody))
        
        let response = await fetch(`${MOOLRE_API_URL}status`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-API-USER': MOOLRE_API_USER,
            'X-API-KEY': MOOLRE_API_KEY,
          },
          body: JSON.stringify(statusRequestBody),
        })

        let responseText = await response.text()
        console.log('Moolre status raw response:', responseText)
        
        let data
        try {
          data = JSON.parse(responseText)
        } catch (e) {
          console.error('Failed to parse Moolre status response:', responseText)
          return new Response(
            JSON.stringify({ 
              success: true, 
              status: 'pending',
              message: 'Checking payment status...',
            }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }

        console.log('Moolre status parsed:', JSON.stringify(data))

        // If external ref lookup fails (SS07 = Transaction not found), try by Moolre transaction ID
        if (data.code === 'SS07' || data.data?.txstatus === 3) {
          // Look up the saved moolre_transaction_id from the payment intent
          const { data: intentRecord } = await supabaseAdmin
            .from('storefront_payment_intents')
            .select('moolre_transaction_id')
            .eq('payment_reference', externalRef)
            .maybeSingle()
          
          if (intentRecord?.moolre_transaction_id) {
            console.log(`External ref not found, retrying with Moolre TX ID: ${intentRecord.moolre_transaction_id}`)
            const txIdStatusBody = {
              type: 1,
              idtype: 2,
              id: intentRecord.moolre_transaction_id,
              accountnumber: MOOLRE_ACCOUNT_NUMBER,
            }
            
            const txIdResponse = await fetch(`${MOOLRE_API_URL}status`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-API-USER': MOOLRE_API_USER,
                'X-API-KEY': MOOLRE_API_KEY,
              },
              body: JSON.stringify(txIdStatusBody),
            })
            
            const txIdResponseText = await txIdResponse.text()
            console.log('Moolre status by TX ID raw response:', txIdResponseText)
            
            try {
              data = JSON.parse(txIdResponseText)
              console.log('Moolre status by TX ID parsed:', JSON.stringify(data))
            } catch (e) {
              console.error('Failed to parse Moolre TX ID status response')
            }
          }
        }

        const apiSuccess = data.status === 1
        const txStatus = data.data?.txstatus
        const moolreTransactionId = data.data?.transactionid
        
        if (apiSuccess && txStatus === 1) {
          // Payment confirmed! Webhook should have created the order
          // Check if order exists (created by webhook)
          console.log('Payment confirmed, checking for order created by webhook...')
          
          const { data: order } = await supabaseAdmin
            .from('storefront_orders')
            .select('id, status, payment_status, product_details')
            .eq('payment_reference', externalRef)
            .maybeSingle()
          
          // Update payment intent status
          await supabaseAdmin
            .from('storefront_payment_intents')
            .update({ 
              payment_status: 'paid',
              moolre_transaction_id: moolreTransactionId 
            })
            .eq('payment_reference', externalRef)
          
          if (order) {
            console.log(`Order ${order.id} found (created by webhook), status: ${order.status}`)
            await triggerStorefrontFulfillment(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, order.id)
            const checkerFields = extractCheckerFulfillment(order.product_details)
            return new Response(
              JSON.stringify({ 
                success: true, 
                status: 'completed',
                message: 'Payment successful! Your order is being processed.',
                moolreTransactionId: moolreTransactionId,
                orderId: order.id,
                orderProcessed: true,
                ...checkerFields,
              }),
              { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          } else {
            // Order not yet created - create it now from payment intent
            console.log('Order not yet created by webhook - creating from payment intent...')
            
            // Fetch the full payment intent to get order details
            const { data: intent } = await supabaseAdmin
              .from('storefront_payment_intents')
              .select('*')
              .eq('payment_reference', externalRef)
              .maybeSingle()
            
            if (intent) {
              // Atomic claim: only create order if intent is pending or just paid
              const { data: newOrder, error: orderError } = await supabaseAdmin
                .from('storefront_orders')
                .insert({
                  agent_id: intent.agent_id,
                  customer_phone: intent.customer_phone,
                  customer_name: intent.customer_name,
                  order_type: intent.order_type,
                  product_details: intent.product_details,
                  amount: intent.amount,
                  status: 'pending',
                  payment_status: 'paid',
                  payment_reference: intent.payment_reference,
                  moolre_transaction_id: moolreTransactionId,
                })
                .select()
                .single()
              
              if (orderError) {
                if (orderError.code === '23505') {
                  // Duplicate - order was created by concurrent webhook
                  console.log('Order created by concurrent process (duplicate key)')
                  const { data: concurrentOrder } = await supabaseAdmin
                    .from('storefront_orders')
                    .select('id, product_details')
                    .eq('payment_reference', externalRef)
                    .maybeSingle()

                  if (concurrentOrder?.id) {
                    await triggerStorefrontFulfillment(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, concurrentOrder.id)
                  }
                  
                  const checkerFields = extractCheckerFulfillment(concurrentOrder?.product_details)
                  return new Response(
                    JSON.stringify({ 
                      success: true, 
                      status: 'completed',
                      message: 'Payment successful! Your order is being processed.',
                      moolreTransactionId: moolreTransactionId,
                      orderId: concurrentOrder?.id,
                      orderProcessed: true,
                      ...checkerFields,
                    }),
                    { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
                  )
                }
                console.error('Failed to create order from status handler:', orderError)
              } else {
                console.log(`Order created from status handler: ${newOrder.id}`)

                await triggerStorefrontFulfillment(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, newOrder.id)
                
                return new Response(
                  JSON.stringify({ 
                    success: true, 
                    status: 'completed',
                    message: 'Payment successful! Your order is being processed.',
                    moolreTransactionId: moolreTransactionId,
                    orderId: newOrder.id,
                    orderProcessed: true,
                  }),
                  { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
                )
              }
            }
            
            // Fallback if no intent found
            return new Response(
              JSON.stringify({ 
                success: true, 
                status: 'completed',
                message: 'Payment successful! Your order is being processed.',
                moolreTransactionId: moolreTransactionId,
                orderProcessed: false,
              }),
              { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          }
        } else if (txStatus === 2) {
          // Payment failed
          await supabaseAdmin
            .from('storefront_payment_intents')
            .update({ payment_status: 'failed' })
            .eq('payment_reference', externalRef)
          
          return new Response(
            JSON.stringify({ 
              success: false, 
              status: 'failed',
              message: data.message || 'Payment failed or was declined.',
            }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        } else {
          // Still pending
          return new Response(
            JSON.stringify({ 
              success: true, 
              status: 'pending',
              message: 'Payment is still processing...',
            }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
      }
    }

    // ============================================================
    // SUBMIT OTP FOR PAYSTACK MOBILE MONEY (MTN Ghana)
    // Required when Charge API returns status: "send_otp"
    // ============================================================
    if (action === 'submit_otp') {
      const { otp, reference } = body
      console.log(`Submitting OTP for Paystack reference: ${reference}`)
      
      if (!otp || !reference) {
        return new Response(
          JSON.stringify({ success: false, message: 'OTP and reference are required', errorCode: 'MISSING_OTP' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      
      if (!PAYSTACK_SECRET_KEY) {
        return new Response(
          JSON.stringify({ success: false, message: 'Paystack not configured', errorCode: 'GATEWAY_CONFIG_ERROR' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      
      try {
        const submitOtpResponse = await fetch(`${PAYSTACK_API_URL}/charge/submit_otp`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${PAYSTACK_SECRET_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            otp: otp,
            reference: reference,
          }),
        })
        
        const submitOtpData = await submitOtpResponse.json()
        console.log('Paystack submit_otp response:', JSON.stringify(submitOtpData))
        
        if (submitOtpData.status === true) {
          const chargeStatus = submitOtpData.data?.status
          const displayText = submitOtpData.data?.display_text || 'Processing payment...'
          
          if (chargeStatus === 'success') {
            // Payment successful!
            await supabaseAdmin
              .from('storefront_payment_intents')
              .update({ 
                payment_status: 'paid',
                moolre_transaction_id: submitOtpData.data?.reference,
              })
              .eq('payment_reference', reference)

            const { orderId } = await ensureStorefrontOrderFromPaidIntent(
              supabaseAdmin,
              SUPABASE_URL,
              SUPABASE_SERVICE_ROLE_KEY,
              reference,
              submitOtpData.data?.reference,
            )
            
            return new Response(
              JSON.stringify({ 
                success: true, 
                status: 'completed',
                message: 'Payment successful! Your order is being processed.',
                chargeStatus: 'success',
                orderId: orderId || undefined,
                orderProcessed: !!orderId,
              }),
              { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          } else if (chargeStatus === 'failed') {
            await supabaseAdmin
              .from('storefront_payment_intents')
              .update({ payment_status: 'failed' })
              .eq('payment_reference', reference)
            
            return new Response(
              JSON.stringify({ 
                success: false, 
                status: 'failed',
                message: submitOtpData.data?.gateway_response || 'Payment failed',
              }),
              { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          } else {
            // Still processing
            return new Response(
              JSON.stringify({ 
                success: true, 
                status: 'pending',
                message: displayText || 'Payment is being processed...',
                chargeStatus: chargeStatus,
              }),
              { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          }
        } else {
          // OTP submission failed
          const errorMessage = submitOtpData.message || 'Invalid OTP. Please try again.'
          console.error('Paystack OTP submission failed:', errorMessage)
          
          return new Response(
            JSON.stringify({ 
              success: false, 
              message: errorMessage,
              errorCode: 'OTP_FAILED',
            }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
      } catch (error) {
        console.error('Paystack OTP submission error:', error)
        return new Response(
          JSON.stringify({ 
            success: false, 
            message: 'Failed to submit OTP. Please try again.',
            errorCode: 'OTP_SUBMIT_ERROR',
          }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    // ============================================================
    // PROCESS MANUALLY CONFIRMED ORDER (from admin panel)
    // For pending payment intents that admin wants to force-confirm
    // ============================================================
    if (action === 'process_confirmed') {
      const authResult = await verifyElevatedRole(
        req,
        SUPABASE_URL,
        Deno.env.get('SUPABASE_ANON_KEY')!,
        ['super_admin', 'admin'],
      )
      if (!authResult.ok) {
        return authFailureResponse(authResult, corsHeaders)
      }

      console.log('Processing manually confirmed order...')
      
      const targetId = orderId || intentId
      if (!targetId) {
        return new Response(
          JSON.stringify({ success: false, message: 'Order or Intent ID is required', errorCode: 'MISSING_ID' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      
      // First check if this is an existing order (legacy flow)
      let existingOrder = null
      const { data: orderData } = await supabaseAdmin
        .from('storefront_orders')
        .select('*')
        .eq('id', targetId)
        .maybeSingle()
      
      if (orderData) {
        existingOrder = orderData
      }
      
      // If no order found, check payment intents
      let paymentIntent = null
      if (!existingOrder) {
        const { data: intentData } = await supabaseAdmin
          .from('storefront_payment_intents')
          .select('*')
          .eq('id', targetId)
          .maybeSingle()
        
        if (intentData) {
          paymentIntent = intentData
        }
      }
      
      if (!existingOrder && !paymentIntent) {
        return new Response(
          JSON.stringify({ success: false, message: 'Order or Intent not found', errorCode: 'NOT_FOUND' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      
      // If we have a payment intent but no order, create the order first
      if (paymentIntent && !existingOrder) {
        console.log('Creating order from payment intent for manual confirmation...')
        
        const { data: newOrder, error: createError } = await supabaseAdmin
          .from('storefront_orders')
          .insert({
            agent_id: paymentIntent.agent_id,
            customer_phone: paymentIntent.customer_phone,
            customer_name: paymentIntent.customer_name,
            order_type: paymentIntent.order_type,
            product_details: paymentIntent.product_details,
            amount: paymentIntent.amount,
            status: 'processing',
            payment_status: 'completed',
            payment_reference: paymentIntent.payment_reference,
            moolre_transaction_id: `MANUAL_CONFIRM_${Date.now()}`,
          })
          .select()
          .single()
        
        if (createError) {
          console.error('Failed to create order from intent:', createError)
          return new Response(
            JSON.stringify({ success: false, message: 'Failed to create order', errorCode: 'ORDER_CREATE_FAILED' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        
        existingOrder = newOrder
        
        // Mark payment intent as paid
        await supabaseAdmin
          .from('storefront_payment_intents')
          .update({ payment_status: 'paid' })
          .eq('id', paymentIntent.id)
      }
      
      // Check if already completed
      if (existingOrder.status === 'completed') {
        console.log(`Order ${existingOrder.id} already completed`)
        return new Response(
          JSON.stringify({ 
            success: true, 
            message: 'Order already processed.',
            orderProcessed: true,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      
      // Process the order (credit commissions, create transaction, send SMS)
      try {
        const result = await processStorefrontOrder(
          supabaseAdmin,
          existingOrder,
          `MANUAL_CONFIRM_${Date.now()}`,
          MOOLRE_SMS_API_KEY,
          MOOLRE_SMS_SENDER_ID
        )
        
        console.log('Manual confirmation order processed successfully:', existingOrder.id)
        
        return new Response(
          JSON.stringify({ 
            success: true, 
            message: 'Order processed successfully.',
            orderProcessed: true,
            ...result,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      } catch (processError: any) {
        console.error('Failed to process manually confirmed order:', processError)
        
        return new Response(
          JSON.stringify({ 
            success: false, 
            message: 'Order processing failed: ' + processError.message,
            orderProcessed: false,
            error: processError.message,
          }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    // Legacy collect action removed — use create_order_and_pay only
    if (action === 'collect') {
      return new Response(
        JSON.stringify({
          success: false,
          message: 'This payment action is no longer supported. Please refresh and try again.',
          errorCode: 'DEPRECATED_ACTION',
        }),
        { status: 410, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    return new Response(
      JSON.stringify({ success: false, message: 'Invalid action', errorCode: 'INVALID_ACTION' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    console.error('Storefront payment error:', errorMessage)
    return new Response(
      JSON.stringify({ 
        success: false, 
        message: 'An unexpected error occurred. Please try again.',
        errorCode: 'UNEXPECTED_ERROR',
        details: errorMessage
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})

// ============================================================
// PROCESS STOREFRONT ORDER (for manual confirmation only)
// Main fulfillment is done by storefront-webhook
// ============================================================
async function processStorefrontOrder(
  supabaseAdmin: any,
  order: any,
  moolreTransactionId: string,
  smsApiKey: string | undefined,
  smsSenderId: string
) {
  console.log('Processing storefront order:', order.id)
  
  const productDetails = order.product_details
  const orderType = order.order_type
  
  // Extract details from various formats
  const extracted = extractProductDetails(productDetails)
  console.log('Extracted product details:', extracted)
  
  // Get agent info - CRITICAL: include 'role' to determine if admin storefront
  const { data: agent, error: agentError } = await supabaseAdmin
    .from('profiles')
    .select('id, full_name, email, phone_number, parent_id, pricing_tier, role')
    .eq('id', order.agent_id)
    .single()
  
  if (agentError || !agent) {
    console.error('Agent not found:', agentError)
    throw new Error('Agent not found')
  }
  
  // Get admin info (parent of agent)
  let admin: any = null
  if (agent.parent_id) {
    const { data: adminData } = await supabaseAdmin
      .from('profiles')
      .select('id, full_name, email, phone_number, business_name, pricing_tier')
      .eq('id', agent.parent_id)
      .single()
    admin = adminData
  }
  
  let transactionId: string | null = null
  let agentCommission = 0
  let adminCommission = 0
  
  const isAdminStorefront = agent.role === 'admin' || agent.role === 'super_admin'
  
  if (orderType === 'data_bundle') {
    const networkName = extracted.networkName
    const sizeGb = extracted.sizeGb
    
    if (!networkName) {
      console.error('Network name not found in product details:', productDetails)
      throw new Error('Network name is required')
    }
    
    // Get network
    const { data: network } = await supabaseAdmin
      .from('networks')
      .select('id, name')
      .ilike('name', `%${networkName}%`)
      .maybeSingle()
    
    if (!network) {
      console.error('Network not found:', networkName)
      throw new Error(`Network ${networkName} not found`)
    }
    
    // Get plan
    const { data: plan } = await supabaseAdmin
      .from('data_plans')
      .select('id, base_price, size_gb')
      .eq('network_id', network.id)
      .eq('size_gb', sizeGb)
      .eq('is_active', true)
      .maybeSingle()
    
    if (!plan) {
      console.error('Plan not found:', sizeGb, 'for network', networkName)
      throw new Error(`Plan ${sizeGb}GB not found`)
    }
    
    let agentCostPrice: number = plan.base_price
    
    if (isAdminStorefront) {
      const adminTier = agent.pricing_tier || 'customer'
      const { data: adminTierPricing } = await supabaseAdmin
        .from('data_plan_tier_pricing')
        .select('price')
        .eq('plan_id', plan.id)
        .eq('pricing_tier', adminTier)
        .maybeSingle()
      
      agentCostPrice = adminTierPricing?.price || plan.base_price
      agentCommission = order.amount - agentCostPrice
      adminCommission = 0
    } else {
      const { data: agentPricing } = await supabaseAdmin
        .from('agent_pricing')
        .select('agent_price')
        .eq('plan_id', plan.id)
        .eq('admin_id', agent.parent_id)
        .eq('pricing_tier', agent.pricing_tier || 'subscriber')
        .maybeSingle()
      
      agentCostPrice = agentPricing?.agent_price || plan.base_price
      agentCommission = order.amount - agentCostPrice
      adminCommission = agentCostPrice - plan.base_price
    }
    
    const reference = order.payment_reference || `SF_${Date.now()}`
    
    // Create transaction for fulfillment
    const { data: newTx, error: txError } = await supabaseAdmin
      .from('transactions')
      .insert({
        user_id: agent.id,
        type: 'purchase',
        amount: agentCostPrice,
        phone_number: order.customer_phone,
        plan_id: plan.id,
        status: 'pending',
        reference: reference,
        source: 'storefront',
        related_order_id: order.id,
        commission_earned_by_parent: adminCommission > 0 ? adminCommission : null,
      })
      .select()
      .single()
    
    if (!txError && newTx) {
      transactionId = newTx.id
    }
    
    // Credit agent commission
    if (agentCommission > 0) {
      const commissionRef = `SF_COMM_${order.id}`
      await supabaseAdmin.rpc('credit_wallet_commission', {
        p_user_id: agent.id,
        p_amount: agentCommission,
        p_reference: commissionRef,
      })
    }
  }
  
  // Update order status — data bundles stay in processing until external-api-cron delivers
  const isDataBundle = orderType === 'data_bundle'
  await supabaseAdmin
    .from('storefront_orders')
    .update({
      status: isDataBundle ? 'processing' : 'completed',
      payment_status: 'completed',
      moolre_transaction_id: moolreTransactionId,
      commission_credited: true,
    })
    .eq('id', order.id)
  
  console.log('Order processed successfully:', order.id)
  
  return {
    transactionId,
    agentCommission,
    adminCommission,
  }
}

// Extract product details from various formats
function extractProductDetails(productDetails: any): { networkName: string | null, sizeGb: number | null, planId: string | null } {
  if (Array.isArray(productDetails) && productDetails.length > 0) {
    const item = productDetails[0]
    const details = item.details || item
    return {
      networkName: details.networkName || details.network_name || item.networkName || item.network_name || null,
      sizeGb: details.sizeGb || details.size_gb || item.sizeGb || item.size_gb || null,
      planId: details.planId || details.plan_id || item.planId || item.plan_id || null,
    }
  }
  
  return {
    networkName: productDetails.networkName || productDetails.network_name || null,
    sizeGb: productDetails.sizeGb || productDetails.size_gb || null,
    planId: productDetails.planId || productDetails.plan_id || null,
  }
}

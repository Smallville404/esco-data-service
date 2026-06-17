import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { createHmac } from "https://deno.land/std@0.168.0/node/crypto.ts"
import { creditStorefrontCommission } from '../_shared/storefront-commission.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-paystack-signature',
}

// Helper function to send SMS via Moolre
async function sendSms(recipient: string, message: string, smsApiKey: string, senderId: string): Promise<boolean> {
  try {
    const response = await fetch('https://api.moolre.com/open/sms/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-VASKEY': smsApiKey,
      },
      body: JSON.stringify({
        type: 1,
        senderid: senderId,
        messages: [{
          recipient: recipient,
          message: message,
          ref: `storefront-paystack-${Date.now()}`,
        }],
      }),
    })
    const result = await response.json()
    console.log(`SMS to ${recipient}:`, result)
    return result.status === 1
  } catch (error) {
    console.error(`Failed to send SMS to ${recipient}:`, error)
    return false
  }
}

// Notify super admins of commission failures
async function notifySuperAdminsOfFailure(
  supabase: any,
  smsApiKey: string | undefined,
  senderId: string,
  orderId: string,
  agentId: string,
  amount: number,
  errorMessage: string
) {
  console.log(`🚨 COMMISSION FAILURE ALERT - Order: ${orderId}, Agent: ${agentId}, Amount: ${amount}`)
  
  if (!smsApiKey) {
    console.warn("No SMS key configured - cannot send super admin alerts")
    return
  }

  const { data: superAdmins, error } = await supabase
    .from("profiles")
    .select("phone_number, full_name")
    .eq("role", "super_admin")
    .not("phone_number", "is", null)

  if (error || !superAdmins?.length) {
    console.error("Failed to get super admins for alert:", error)
    return
  }

  const alertMessage = `⚠️ COMMISSION ALERT: Failed to credit GHS ${amount.toFixed(2)} for Paystack storefront order ${orderId.slice(0, 8)}. Error: ${errorMessage.slice(0, 50)}. Check reconciliation.`

  for (const admin of superAdmins) {
    if (admin.phone_number) {
      await sendSms(admin.phone_number, alertMessage, smsApiKey, senderId)
    }
  }
}

// Verify Paystack webhook signature
function verifyPaystackSignature(payload: string, signature: string, secretKey: string): boolean {
  const hash = createHmac('sha512', secretKey).update(payload).digest('hex')
  return hash === signature
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  const startTime = Date.now()
  let supabase: any = null

  try {
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const PAYSTACK_SECRET_KEY = Deno.env.get('PAYSTACK_SECRET_KEY')
    const MOOLRE_SMS_API_KEY = Deno.env.get('MOOLRE_SMS_API_KEY')
    const MOOLRE_SMS_SENDER_ID = Deno.env.get('MOOLRE_SMS_SENDER_ID') || 'Rexamart GH'

    if (!PAYSTACK_SECRET_KEY) {
      console.error('Paystack secret key not configured')
      return new Response(
        JSON.stringify({ message: 'Webhook not configured' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!)

    // Get raw body for signature verification
    const rawBody = await req.text()
    const signature = req.headers.get('x-paystack-signature')

    console.log('Paystack webhook received')

    // Verify signature
    if (!signature || !verifyPaystackSignature(rawBody, signature, PAYSTACK_SECRET_KEY)) {
      console.error('Invalid Paystack webhook signature')
      return new Response(
        JSON.stringify({ message: 'Invalid signature' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log('Paystack signature verified')

    const data = JSON.parse(rawBody)
    console.log('Paystack webhook event:', data.event)

    // Log the webhook
    await supabase.from('webhook_logs').insert({
      source: 'paystack',
      endpoint: 'storefront-paystack-webhook',
      method: req.method,
      payload: data,
      status: 'received',
      ip_address: req.headers.get('x-forwarded-for') || 'unknown',
    })

    // Only process successful charges
    if (data.event !== 'charge.success') {
      console.log(`Ignoring event: ${data.event}`)
      return new Response(
        JSON.stringify({ message: 'Event ignored' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const paymentData = data.data
    const reference = paymentData.reference
    const amountInKobo = paymentData.amount
    const amount = amountInKobo / 100 // Convert from kobo/pesewas to main currency

    console.log(`Processing Paystack payment - ref: ${reference}, amount: ${amount}`)

    // ============================================================
    // WALLET TOP-UP via Paystack (reference format: Instant_{userId}_{ts})
    // ============================================================
    if (reference?.startsWith('Instant_')) {
      const parts = reference.split('_')
      const userId = parts[1]
      if (!userId) {
        console.error('Invalid Instant_ reference, missing userId:', reference)
        return new Response(JSON.stringify({ message: 'Invalid reference' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }

      console.log(`Crediting wallet for top-up - user: ${userId}, amount: ${amount}`)
      const { data: creditResult, error: creditError } = await supabase.rpc('credit_wallet', {
        p_user_id: userId,
        p_amount: amount,
        p_reference: `Wallet topup via Paystack`,
        p_idempotency_key: reference,
        p_description: `Instant Top-up via Paystack - GHC${amount.toFixed(2)}`,
      })
      const parsed = typeof creditResult === 'string' ? JSON.parse(creditResult) : creditResult
      if (creditError || !parsed?.success) {
        console.error('Top-up credit failed:', creditError, parsed)
        return new Response(JSON.stringify({ message: 'Failed to credit wallet' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }
      console.log('Wallet top-up credited. New balance:', parsed?.new_balance)
      return new Response(JSON.stringify({ message: 'Top-up processed' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    // Check for STOREFRONT order reference (supports both new SF_ and legacy order_STOREFRONT_ formats)
    const isStorefrontRef = reference?.startsWith('SF_') || reference?.startsWith('order_STOREFRONT_')
    if (!isStorefrontRef) {
      console.log('Not a storefront order, ignoring')
      return new Response(
        JSON.stringify({ message: 'Not a storefront order' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Determine order type from payment intent (database lookup is source of truth)
    const isLegacyRef = reference.startsWith('order_STOREFRONT_')
    const legacyRefParts = isLegacyRef ? reference.split('_') : []
    let isAfaOrder = isLegacyRef ? legacyRefParts[2] === 'AFA' : false

    // ATOMIC CLAIM: Only proceed if we can successfully update from 'pending' to 'paid'
    const { data: claimedIntent, error: claimError } = await supabase
      .from('storefront_payment_intents')
      .update({ payment_status: 'paid', moolre_transaction_id: paymentData.id?.toString() })
      .eq('payment_reference', reference)
      .eq('payment_status', 'pending')
      .select()
      .maybeSingle()

    if (claimError) {
      console.error('Error claiming payment intent:', claimError)
      return new Response(
        JSON.stringify({ message: 'Failed to process payment' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    let intentToProcess = claimedIntent

    if (!claimedIntent) {
      // Check if order already exists
      const { data: existingOrder } = await supabase
        .from('storefront_orders')
        .select('id, commission_credited')
        .eq('payment_reference', reference)
        .maybeSingle()

      if (existingOrder) {
        console.log(`Order already exists: ${existingOrder.id}`)
        return new Response(
          JSON.stringify({ message: 'Order already processed' }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      // Check if intent exists but was already marked as paid (race condition with storefront-payment)
      const { data: paidIntent } = await supabase
        .from('storefront_payment_intents')
        .select('*')
        .eq('payment_reference', reference)
        .eq('payment_status', 'paid')
        .maybeSingle()

      if (paidIntent) {
        console.log(`Found paid intent ${paidIntent.id} without order - will create order`)
        intentToProcess = paidIntent
      } else {
        console.error(`Payment intent not found for ref ${reference}`)
        return new Response(
          JSON.stringify({ message: 'Payment intent not found' }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    console.log(`Processing intent ${intentToProcess.id}`)

    // Determine AFA status from intent's order_type for SF_ refs
    let isCheckerOrder = false
    if (!isLegacyRef && intentToProcess.order_type) {
      isAfaOrder = intentToProcess.order_type === 'afa' || intentToProcess.order_type === 'afa_registration'
      isCheckerOrder = intentToProcess.order_type === 'result_checker'
    }

    // Create the order
    const { data: newOrder, error: orderError } = await supabase
      .from('storefront_orders')
      .insert({
        agent_id: intentToProcess.agent_id,
        customer_phone: intentToProcess.customer_phone,
        customer_name: intentToProcess.customer_name,
        order_type: intentToProcess.order_type,
        product_details: intentToProcess.product_details,
        amount: intentToProcess.amount,
        status: 'processing',
        payment_status: 'paid',
        payment_reference: reference,
        moolre_transaction_id: paymentData.id?.toString(),
      })
      .select()
      .single()

    if (orderError) {
      if (orderError.code === '23505') {
        console.log('Order created by concurrent process')
        return new Response(
          JSON.stringify({ message: 'Order processed by concurrent request' }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      console.error('Failed to create order:', orderError)
      return new Response(
        JSON.stringify({ message: 'Failed to create order' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log(`Order created: ${newOrder.id}`)

    // Process the order (commissions, transactions, SMS)
    if (isAfaOrder) {
      await processAfaOrder(supabase, newOrder, paymentData.id?.toString(), MOOLRE_SMS_API_KEY, MOOLRE_SMS_SENDER_ID)
    } else if (isCheckerOrder) {
      await processCheckerOrder(supabase, newOrder, paymentData.id?.toString(), MOOLRE_SMS_API_KEY, MOOLRE_SMS_SENDER_ID)
    } else {
      await processDataBundleOrder(supabase, newOrder, paymentData.id?.toString(), MOOLRE_SMS_API_KEY, MOOLRE_SMS_SENDER_ID)
    }

    console.log(`Paystack webhook processed in ${Date.now() - startTime}ms`)

    return new Response(
      JSON.stringify({ message: 'Order processed successfully' }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    console.error('Paystack webhook error:', error)
    return new Response(
      JSON.stringify({ message: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})

// ============================================================
// PROCESS RESULT CHECKER ORDER
// ============================================================
async function processCheckerOrder(
  supabase: any,
  order: any,
  transactionId: string,
  smsApiKey: string | undefined,
  senderId: string,
) {
  const agentId = order.agent_id
  const customerPhone = order.customer_phone
  const sellPrice = parseFloat(order.amount)
  const rawPD = order.product_details as any
  const pd = Array.isArray(rawPD) ? (rawPD[0]?.details || rawPD[0] || {}) : (rawPD || {})
  const examType = (pd.examType || pd.exam_type || 'WASSCE').toString().toUpperCase()

  const { data: agent } = await supabase
    .from('profiles')
    .select('id, full_name, phone_number, role')
    .eq('id', agentId)
    .single()

  if (!agent) throw new Error('Agent not found')

  const { data: allSettings } = await supabase
    .from('admin_result_checker_settings')
    .select('admin_id, wassce_price, bece_price')

  const pinSource = allSettings?.find((s: { admin_id: string }) => s.admin_id !== agentId) ?? allSettings?.[0]
  if (!pinSource?.admin_id) throw new Error('Result checker stock source not configured')

  const ownerCost = examType === 'BECE'
    ? parseFloat(pinSource.bece_price)
    : parseFloat(pinSource.wassce_price)

  const { data: availablePin, error: pinError } = await supabase
    .from('result_checker_pins')
    .select('id, pin, serial_number, price')
    .eq('admin_id', pinSource.admin_id)
    .eq('exam_type', examType)
    .eq('status', 'available')
    .eq('price', ownerCost)
    .limit(1)
    .maybeSingle()

  if (pinError || !availablePin) {
    await supabase.from('storefront_orders').update({ status: 'failed', commission_error: 'No PINs available' }).eq('id', order.id)
    throw new Error(`No ${examType} checker PINs available`)
  }

  const { data: creditResult, error: creditError } = await supabase.rpc('credit_wallet', {
    p_user_id: pinSource.admin_id,
    p_amount: ownerCost,
    p_reference: `Storefront Checker: ${examType} ${order.id}`,
    p_initiated_by: agentId,
  })

  if (creditError) throw new Error(creditError.message)
  const creditData = typeof creditResult === 'string' ? JSON.parse(creditResult) : creditResult
  if (!creditData?.success) throw new Error(creditData?.error || 'Failed to credit platform wallet')

  await supabase
    .from('result_checker_pins')
    .update({ status: 'sold', sold_at: new Date().toISOString() })
    .eq('id', availablePin.id)

  await supabase.from('result_checker_sales').insert({
    pin_id: availablePin.id,
    agent_id: agentId,
    admin_id: pinSource.admin_id,
    exam_type: examType,
    amount: sellPrice,
    admin_wallet_transaction_id: creditData.transaction_id,
  })

  const commission = Math.max(0, sellPrice - ownerCost)
  let commissionCredited = order.commission_credited || false

  if (commission > 0 && !commissionCredited) {
    const commissionRef = `SF_COMM_CHECKER_${order.id}`
    const { data: existingComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', agentId)
      .eq('type', 'credit')
      .eq('source', 'storefront')
      .or(`reference.eq.${commissionRef},reference.ilike.SF_COMM_CHECKER_%${order.id}%`)
      .maybeSingle()

    if (!existingComm) {
      const { error: commErr } = await creditStorefrontCommission(
        supabase,
        agentId,
        commission,
        commissionRef,
      )
      if (!commErr) commissionCredited = true
    } else {
      commissionCredited = true
    }
  } else {
    commissionCredited = true
  }

  const fulfilledDetails = {
    ...pd,
    examType,
    exam_type: examType,
    pin: availablePin.pin,
    serial_number: availablePin.serial_number,
    pin_id: availablePin.id,
  }
  const updatedProductDetails = Array.isArray(rawPD)
    ? [{ ...(rawPD[0] || {}), details: fulfilledDetails, ...fulfilledDetails }]
    : fulfilledDetails

  await supabase
    .from('storefront_orders')
    .update({
      status: 'completed',
      product_details: updatedProductDetails,
      commission_credited: commissionCredited,
    })
    .eq('id', order.id)

  if (smsApiKey) {
    const customerMsg = `Your ${examType} Result Checker PIN: ${availablePin.pin}, Serial: ${availablePin.serial_number}. Thank you for your purchase!`
    await sendSms(customerPhone, customerMsg, smsApiKey, senderId)
    if (agent.phone_number && commission > 0) {
      await sendSms(agent.phone_number, `Commission Alert: You earned GHS ${commission.toFixed(2)} from a ${examType} Result Checker sale.`, smsApiKey, senderId)
    }
  }

  console.log(`Checker order ${order.id} fulfilled, txn ${transactionId}`)
}

// ============================================================
// PROCESS AFA ORDER (aligned with storefront-webhook logic)
// ============================================================
async function processAfaOrder(
  supabase: any,
  order: any,
  transactionId: string,
  smsApiKey: string | undefined,
  senderId: string,
) {
  const rawPD = order.product_details as any
  const pd = Array.isArray(rawPD) ? (rawPD[0]?.details || rawPD[0] || {}) : (rawPD || {})
  const agentId = order.agent_id
  const customerPhone = order.customer_phone
  const price = parseFloat(order.amount)
  const customerName = order.customer_name || pd.customerName || 'Customer'
  const cardId = pd.cardId || pd.card_id || 'PENDING'
  const cardType = pd.cardType || pd.card_type || 'Unknown'
  const region = pd.region || 'Unknown'
  const occupation = pd.occupation || 'Unknown'

  console.log(`AFA Order - Agent: ${agentId}, Customer: ${customerPhone}, Price: ${price}`)

  const { data: agent } = await supabase
    .from('profiles')
    .select('id, full_name, phone_number, parent_id, business_name, pricing_tier, role')
    .eq('id', agentId)
    .single()

  if (!agent) {
    console.error('Agent not found:', agentId)
    return
  }

  const isAdminStorefront = agent.role === 'admin' || agent.role === 'super_admin'

  // Get ALL AFA tier pricing
  const { data: tierPricing } = await supabase
    .from('afa_tier_pricing')
    .select('price, pricing_tier')
    .eq('is_active', true)
    .limit(10)

  let ownerCost = 20
  // Cascading commission holders
  let parentAgentId: string | null = null
  let parentAgentCommission = 0
  let grandparentId: string | null = null
  let grandparentCommission = 0
  let adminId: string | null = null
  let adminCommission = 0

  if (isAdminStorefront) {
    // Admin storefront: cost = admin's tier price
    const adminTier = agent.pricing_tier || 'customer'
    const tierPrice = tierPricing?.find((t: any) => t.pricing_tier === adminTier)
    if (tierPrice) ownerCost = tierPrice.price
  } else if (agent.parent_id && tierPricing) {
    // Agent/sub-agent storefront
    const { data: parentProfile } = await supabase
      .from('profiles')
      .select('pricing_tier, parent_id, role')
      .eq('id', agent.parent_id)
      .maybeSingle()
    
    const isSubAgent = parentProfile?.role === 'agent'

    // Get agent's own AFA cost
    const { data: agentAfaPricing } = await supabase
      .from('agent_afa_pricing')
      .select('price')
      .eq('agent_id', agentId)
      .eq('is_active', true)
      .maybeSingle()

    if (agentAfaPricing?.price) {
      ownerCost = agentAfaPricing.price
    } else {
      const agentTier = agent.pricing_tier || 'subscriber'
      const tierPrice = tierPricing.find((t: any) => t.pricing_tier === agentTier)
      if (tierPrice) ownerCost = tierPrice.price
    }

    if (isSubAgent && parentProfile?.parent_id) {
      // SUB-AGENT: parent is agent, grandparent is admin
      const gpId = parentProfile.parent_id

      // Parent agent's AFA cost
      const { data: parentAfaPricing } = await supabase
        .from('agent_afa_pricing')
        .select('price')
        .eq('agent_id', agent.parent_id)
        .eq('is_active', true)
        .maybeSingle()

      let parentCost = parentAfaPricing?.price
      if (!parentCost) {
        const parentTier = parentProfile.pricing_tier || 'subscriber'
        const parentTierPrice = tierPricing.find((t: any) => t.pricing_tier === parentTier)
        parentCost = parentTierPrice?.price || 20
      }

      // Parent agent margin = sub-agent cost - parent's cost
      const parentMargin = Math.max(0, ownerCost - parentCost)
      if (parentMargin > 0) {
        parentAgentId = agent.parent_id
        parentAgentCommission = parentMargin
      }

      // Grandparent admin's AFA cost
      const { data: gpProfile } = await supabase
        .from('profiles')
        .select('pricing_tier')
        .eq('id', gpId)
        .maybeSingle()

      const gpTier = gpProfile?.pricing_tier || 'customer'
      const gpTierPrice = tierPricing.find((t: any) => t.pricing_tier === gpTier)
      const gpCost = gpTierPrice?.price || 20

      const gpMargin = Math.max(0, parentCost - gpCost)
      if (gpMargin > 0) {
        grandparentId = gpId
        grandparentCommission = gpMargin
      }

      console.log(`AFA Sub-agent: ownerCost=${ownerCost}, parentCost=${parentCost}, gpCost=${gpCost}`)
      console.log(`AFA Margins: parent=${parentMargin}, grandparent=${gpMargin}`)
    } else if (!isSubAgent && agent.parent_id) {
      // REGULAR AGENT: parent is admin
      const adminTier = parentProfile?.pricing_tier || 'customer'
      const adminTierPrice = tierPricing.find((t: any) => t.pricing_tier === adminTier)
      const adminCost = adminTierPrice?.price || 20

      const margin = Math.max(0, ownerCost - adminCost)
      if (margin > 0) {
        adminId = agent.parent_id
        adminCommission = margin
      }

      console.log(`AFA Regular agent: ownerCost=${ownerCost}, adminCost=${adminCost}, adminMargin=${margin}`)
    }
  }

  const commission = price - ownerCost
  console.log(`AFA Commission - Price: ${price}, Cost: ${ownerCost}, Commission: ${commission}`)

  // Create AFA order record
  const { data: existingAfaOrder } = await supabase
    .from('afa_orders')
    .select('id')
    .eq('card_id', cardId)
    .eq('agent_id', agentId)
    .maybeSingle()

  if (!existingAfaOrder) {
    // Resolve admin_id for visibility
    let resolvedAdminId: string | null = null
    if (isAdminStorefront) {
      resolvedAdminId = agentId
    } else if (agent.parent_id) {
      const { data: parentCheck } = await supabase
        .from('profiles')
        .select('role, parent_id')
        .eq('id', agent.parent_id)
        .maybeSingle()
      if (parentCheck?.role === 'agent' && parentCheck?.parent_id) {
        resolvedAdminId = parentCheck.parent_id
      } else {
        resolvedAdminId = agent.parent_id
      }
    }

    await supabase.from('afa_orders').insert({
      agent_id: agentId,
      admin_id: resolvedAdminId,
      customer_name: customerName,
      customer_phone: customerPhone,
      card_id: cardId,
      card_type: cardType,
      region: region,
      occupation: occupation,
      amount: ownerCost,
      commission_earned: commission > 0 ? commission : 0,
      status: 'pending',
      source: 'storefront',
    })
  }

  // Credit agent/admin commission
  let commissionCredited = false
  if (commission > 0) {
    const commissionRef = `SF_COMM_AFA_${order.id}`
    const { data: existingComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', agentId)
      .eq('type', 'credit')
      .eq('source', 'storefront')
      .or(`reference.eq.${commissionRef},reference.ilike.SF_COMM_AFA_%${order.id}%`)
      .maybeSingle()

    if (existingComm) {
      console.log(`AFA Commission already credited: ${existingComm.id}`)
      commissionCredited = true
    } else {
      const { data: creditResult, error: creditError } = await creditStorefrontCommission(
        supabase,
        agentId,
        commission,
        commissionRef,
      )

      if (creditError) {
        if (creditError.message?.includes('duplicate') || creditError.message?.includes('already')) {
          commissionCredited = true
        } else {
          console.error('Failed to credit AFA commission:', creditError)
          await notifySuperAdminsOfFailure(supabase, smsApiKey, senderId, order.id, agentId, commission, creditError.message)
        }
      } else if (creditResult?.already_processed) {
        commissionCredited = true
      } else {
        console.log(`Agent ${agentId} credited AFA commission: ${commission}`)
        commissionCredited = true
      }
    }
  } else {
    commissionCredited = true
  }

  // CASCADING: Credit parent agent for sub-agent AFA sales (SF_ADMIN_COMM_AFA_)
  if (parentAgentId && parentAgentCommission > 0) {
    const parentCommRef = `SF_ADMIN_COMM_AFA_${order.id}`
    const { data: existingParentComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', parentAgentId)
      .eq('type', 'credit')
      .or(`reference.eq.${parentCommRef},reference.ilike.SF_ADMIN_COMM_AFA_%${order.id}%`)
      .maybeSingle()

    if (!existingParentComm) {
      const { error: parentCreditError } = await creditStorefrontCommission(
        supabase,
        parentAgentId,
        parentAgentCommission,
        parentCommRef,
      )

      if (parentCreditError && !parentCreditError.message?.includes('duplicate') && !parentCreditError.message?.includes('already')) {
        console.error('Failed to credit AFA parent agent commission:', parentCreditError)
      } else {
        console.log(`Parent agent ${parentAgentId} credited AFA commission: ${parentAgentCommission}`)
        if (smsApiKey) {
          const { data: parentAgentProfile } = await supabase
            .from('profiles')
            .select('phone_number, full_name')
            .eq('id', parentAgentId)
            .maybeSingle()
          if (parentAgentProfile?.phone_number) {
            const msg = `Commission Alert: You earned GHS ${parentAgentCommission.toFixed(2)} from sub-agent ${agent.full_name || 'agent'}'s AFA Registration sale.`
            await sendSms(parentAgentProfile.phone_number, msg, smsApiKey, senderId)
          }
        }
      }
    }
  }

  // CASCADING: Credit grandparent admin for sub-agent AFA sales (SF_GP_COMM_AFA_)
  if (grandparentId && grandparentCommission > 0) {
    const gpCommRef = `SF_GP_COMM_AFA_${order.id}`
    const { data: existingGpComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', grandparentId)
      .eq('type', 'credit')
      .eq('source', 'storefront')
      .or(`reference.eq.${gpCommRef},reference.ilike.SF_GP_COMM_AFA_%${order.id}%`)
      .maybeSingle()

    if (!existingGpComm) {
      const { error: gpCreditError } = await creditStorefrontCommission(
        supabase,
        grandparentId,
        grandparentCommission,
        gpCommRef,
      )

      if (gpCreditError && !gpCreditError.message?.includes('duplicate') && !gpCreditError.message?.includes('already')) {
        console.error('Failed to credit AFA grandparent commission:', gpCreditError)
      } else {
        console.log(`Grandparent admin ${grandparentId} credited AFA commission: ${grandparentCommission}`)
        if (smsApiKey) {
          const { data: gpProfile } = await supabase
            .from('profiles')
            .select('phone_number')
            .eq('id', grandparentId)
            .maybeSingle()
          if (gpProfile?.phone_number) {
            const msg = `Sub-Agent Commission: GHS ${grandparentCommission.toFixed(2)} from sub-agent's AFA Registration storefront sale.`
            await sendSms(gpProfile.phone_number, msg, smsApiKey, senderId)
          }
        }
      }
    }
  }

  // CASCADING: Credit admin for regular agent AFA sales (SF_ADMIN_COMM_AFA_)
  if (adminId && adminCommission > 0) {
    const adminCommRef = `SF_ADMIN_COMM_AFA_${order.id}`
    const { data: existingAdminComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', adminId)
      .eq('type', 'credit')
      .or(`reference.eq.${adminCommRef},reference.ilike.SF_ADMIN_COMM_AFA_%${order.id}%`)
      .maybeSingle()

    if (!existingAdminComm) {
      const { error: adminCreditError } = await creditStorefrontCommission(
        supabase,
        adminId,
        adminCommission,
        adminCommRef,
      )

      if (adminCreditError && !adminCreditError.message?.includes('duplicate') && !adminCreditError.message?.includes('already')) {
        console.error('Failed to credit AFA admin commission:', adminCreditError)
      } else {
        console.log(`Admin ${adminId} credited AFA commission: ${adminCommission}`)
        if (smsApiKey) {
          const { data: adminProfile } = await supabase
            .from('profiles')
            .select('phone_number, full_name')
            .eq('id', adminId)
            .maybeSingle()
          if (adminProfile?.phone_number) {
            const msg = `Commission Alert: You earned GHS ${adminCommission.toFixed(2)} from ${agent.full_name || 'agent'}'s AFA Registration sale.`
            await sendSms(adminProfile.phone_number, msg, smsApiKey, senderId)
          }
        }
      }
    }
  }

  // Update order status
  await supabase
    .from('storefront_orders')
    .update({
      status: 'completed',
      commission_credited: commissionCredited,
    })
    .eq('id', order.id)

  // Send SMS notifications
  if (smsApiKey) {
    const customerMsg = `Your AFA Registration has been received! Card ID: ${cardId}. Processing shortly. Thank you!`
    await sendSms(customerPhone, customerMsg, smsApiKey, senderId)

    if (agent.phone_number && commission > 0) {
      const agentMsg = `Commission Alert: You earned GHS ${commission.toFixed(2)} from AFA Registration for ${customerName}.`
      await sendSms(agent.phone_number, agentMsg, smsApiKey, senderId)
    }
  }

  console.log(`AFA Order ${order.id} processed successfully`)
}

// ============================================================
// PROCESS DATA BUNDLE ORDER (aligned with storefront-webhook logic)
// ============================================================
async function processDataBundleOrder(
  supabase: any,
  order: any,
  transactionId: string,
  smsApiKey: string | undefined,
  senderId: string,
) {
  const rawPD = order.product_details as any
  const pd = Array.isArray(rawPD) ? (rawPD[0]?.details || rawPD[0] || {}) : (rawPD || {})
  const agentId = order.agent_id
  const beneficiaryPhone = order.customer_phone
  const price = parseFloat(order.amount)
  const planId = pd.planId || pd.plan_id
  const bundleSizeGB = pd.sizeGb || pd.size_gb || pd.bundle_value || 1
  const networkName = pd.networkName || pd.network_name || 'Unknown'

  console.log(`Data Order - Agent: ${agentId}, Beneficiary: ${beneficiaryPhone}, Size: ${bundleSizeGB}GB, Price: ${price}`)

  const { data: agent } = await supabase
    .from('profiles')
    .select('id, full_name, phone_number, parent_id, business_name, pricing_tier, role')
    .eq('id', agentId)
    .single()

  if (!agent) {
    console.error('Agent not found:', agentId)
    return
  }

  const isAdminStorefront = agent.role === 'admin' || agent.role === 'super_admin'

  let ownerCostPrice = price
  let commission = 0
  // Cascading commission holders
  let parentCommissionAmount = 0
  let parentCommissionUserId: string | null = null
  let gpCommissionAmount = 0
  let gpCommissionUserId: string | null = null

  if (isAdminStorefront) {
    // Admin storefront: cost = admin's tier price (with Sunday MTN support)
    if (agent.pricing_tier && planId) {
      const isMtnNetwork = networkName.toLowerCase().includes('mtn')
      if (isMtnNetwork) {
        const { data: effectivePrice } = await supabase.rpc('get_effective_mtn_price', {
          p_plan_id: planId,
          p_pricing_tier: agent.pricing_tier,
        })
        ownerCostPrice = effectivePrice ?? price
      } else {
        const { data: tierPricing } = await supabase
          .from('data_plan_tier_pricing')
          .select('price')
          .eq('plan_id', planId)
          .eq('pricing_tier', agent.pricing_tier)
          .maybeSingle()
        ownerCostPrice = tierPricing?.price || price
      }
    }
    commission = price - ownerCostPrice
  } else if (agent.parent_id && planId) {
    // Agent/sub-agent storefront
    const { data: parentProfile } = await supabase
      .from('profiles')
      .select('pricing_tier, parent_id, role, phone_number, full_name')
      .eq('id', agent.parent_id)
      .maybeSingle()

    const isSubAgent = parentProfile?.role === 'agent'

    if (isSubAgent && parentProfile?.parent_id) {
      // ============================================================
      // SUB-AGENT: 3-level hierarchy (Sub-Agent -> Parent Agent -> Grandparent Admin)
      // ============================================================
      const gpAdminId = parentProfile.parent_id
      const subAgentTier = agent.pricing_tier || 'subscriber'
      const parentTier = parentProfile.pricing_tier || 'subscriber'

      // Sub-agent's cost = what parent agent charges them
      const { data: subAgentPricingFromParent } = await supabase
        .from('agent_pricing')
        .select('agent_price')
        .eq('admin_id', agent.parent_id)
        .eq('plan_id', planId)
        .eq('pricing_tier', subAgentTier)
        .maybeSingle()

      if (subAgentPricingFromParent?.agent_price) {
        ownerCostPrice = subAgentPricingFromParent.agent_price
      } else {
        // Fallback: grandparent's agent_pricing
        const { data: gpAgentPricing } = await supabase
          .from('agent_pricing')
          .select('agent_price')
          .eq('admin_id', gpAdminId)
          .eq('plan_id', planId)
          .eq('pricing_tier', subAgentTier)
          .maybeSingle()

        if (gpAgentPricing?.agent_price) {
          ownerCostPrice = gpAgentPricing.agent_price
        } else {
          const { data: tierPricing } = await supabase
            .from('data_plan_tier_pricing')
            .select('price')
            .eq('plan_id', planId)
            .eq('pricing_tier', subAgentTier)
            .maybeSingle()
          ownerCostPrice = tierPricing?.price || price
        }
      }

      commission = price - ownerCostPrice

      // Parent agent's cost = what grandparent charges them
      const { data: parentAgentPricing } = await supabase
        .from('agent_pricing')
        .select('agent_price')
        .eq('admin_id', gpAdminId)
        .eq('plan_id', planId)
        .eq('pricing_tier', parentTier)
        .maybeSingle()

      let parentAgentCost = parentAgentPricing?.agent_price
      if (!parentAgentCost) {
        const { data: legacyPricing } = await supabase
          .from('agent_pricing')
          .select('agent_price')
          .eq('admin_id', gpAdminId)
          .eq('plan_id', planId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        parentAgentCost = legacyPricing?.agent_price
      }
      if (!parentAgentCost) {
        const { data: gpTierPricing } = await supabase
          .from('data_plan_tier_pricing')
          .select('price')
          .eq('plan_id', planId)
          .eq('pricing_tier', parentTier)
          .maybeSingle()
        parentAgentCost = gpTierPricing?.price || 0
      }

      // Parent agent margin = sub-agent cost - parent agent cost
      const parentAgentMargin = Math.max(0, ownerCostPrice - (parentAgentCost || 0))
      if (parentAgentMargin > 0) {
        parentCommissionUserId = agent.parent_id
        parentCommissionAmount = parentAgentMargin
      }

      // Grandparent admin cost from their tier pricing
      const { data: gpProfile } = await supabase
        .from('profiles')
        .select('pricing_tier, phone_number, full_name')
        .eq('id', gpAdminId)
        .maybeSingle()

      const gpTier = gpProfile?.pricing_tier || 'customer'
      const { data: gpCostPricing } = await supabase
        .from('data_plan_tier_pricing')
        .select('price')
        .eq('plan_id', planId)
        .eq('pricing_tier', gpTier)
        .maybeSingle()
      const grandparentCost = gpCostPricing?.price || 0
      const grandparentMargin = Math.max(0, (parentAgentCost || 0) - grandparentCost)

      if (grandparentMargin > 0) {
        gpCommissionUserId = gpAdminId
        gpCommissionAmount = grandparentMargin
      }

      console.log(`Sub-agent hierarchy: ownerCost=${ownerCostPrice}, parentCost=${parentAgentCost}, gpCost=${grandparentCost}`)
      console.log(`Margins: parent=${parentAgentMargin}, grandparent=${grandparentMargin}`)
    } else {
      // ============================================================
      // REGULAR AGENT: Agent -> Admin
      // ============================================================
      const agentTier = agent.pricing_tier || 'subscriber'

      // Agent's cost from admin's pricing
      const { data: agentPricing } = await supabase
        .from('agent_pricing')
        .select('agent_price')
        .eq('admin_id', agent.parent_id)
        .eq('plan_id', planId)
        .eq('pricing_tier', agentTier)
        .maybeSingle()

      if (agentPricing?.agent_price) {
        ownerCostPrice = agentPricing.agent_price
      } else {
        // Fallback: legacy pricing
        const { data: legacyPricing } = await supabase
          .from('agent_pricing')
          .select('agent_price')
          .eq('admin_id', agent.parent_id)
          .eq('plan_id', planId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        if (legacyPricing?.agent_price) {
          ownerCostPrice = legacyPricing.agent_price
        }
      }

      commission = price - ownerCostPrice

      // Admin commission = agent cost - admin's own tier cost
      if (parentProfile?.pricing_tier) {
        const isMtnNetwork = networkName.toLowerCase().includes('mtn')
        let adminCostToSuperAdmin = 0

        if (isMtnNetwork) {
          const { data: effectiveAdminCost } = await supabase.rpc('get_effective_mtn_price', {
            p_plan_id: planId,
            p_pricing_tier: parentProfile.pricing_tier,
          })
          adminCostToSuperAdmin = effectiveAdminCost ?? 0
        } else {
          const { data: adminTierPricing } = await supabase
            .from('data_plan_tier_pricing')
            .select('price')
            .eq('plan_id', planId)
            .eq('pricing_tier', parentProfile.pricing_tier)
            .maybeSingle()
          adminCostToSuperAdmin = adminTierPricing?.price || 0
        }

        const adminMargin = Math.max(0, ownerCostPrice - adminCostToSuperAdmin)
        if (adminMargin > 0) {
          parentCommissionUserId = agent.parent_id
          parentCommissionAmount = adminMargin
        }
        console.log(`Admin commission: agent cost (${agentTier}) ${ownerCostPrice} - admin cost ${adminCostToSuperAdmin} = ${adminMargin}`)
      }
    }
  }

  console.log(`Final commission: paid=${price}, ownerCost=${ownerCostPrice}, commission=${commission}`)

  // Create fulfillment transaction (so external-api-cron picks it up)
  if (planId) {
    const txRef = order.payment_reference
    const { data: existingTx } = await supabase
      .from('transactions')
      .select('id')
      .eq('reference', txRef)
      .eq('source', 'storefront')
      .maybeSingle()

    if (!existingTx) {
      await supabase.from('transactions').insert({
        user_id: agentId,
        amount: ownerCostPrice,
        type: 'purchase',
        status: 'pending',
        reference: txRef,
        phone_number: beneficiaryPhone,
        plan_id: planId,
        commission_earned_by_parent: parentCommissionAmount > 0 ? parentCommissionAmount : null,
        source: 'storefront',
        description: `Storefront order: ${bundleSizeGB}GB ${networkName} for ${beneficiaryPhone}`,
      })
    }
  }

  // Credit agent/admin commission (SF_COMM_)
  let commissionCredited = false
  if (commission > 0) {
    const commissionRef = `SF_COMM_${order.id}`
    const { data: existingComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', agentId)
      .eq('type', 'credit')
      .eq('source', 'storefront')
      .or(`reference.eq.${commissionRef},reference.ilike.SF_COMM_%${order.id}%`)
      .maybeSingle()

    if (existingComm) {
      console.log(`Commission already credited: ${existingComm.id}`)
      commissionCredited = true
    } else {
      const { data: creditResult, error: creditError } = await creditStorefrontCommission(
        supabase,
        agentId,
        commission,
        commissionRef,
      )

      if (creditError) {
        if (creditError.message?.includes('duplicate') || creditError.message?.includes('already')) {
          commissionCredited = true
        } else {
          console.error('Failed to credit commission:', creditError)
          await notifySuperAdminsOfFailure(supabase, smsApiKey, senderId, order.id, agentId, commission, creditError.message)
        }
      } else if (creditResult?.already_processed) {
        commissionCredited = true
      } else {
        console.log(`Agent ${agentId} credited commission: ${commission}`)
        commissionCredited = true
      }
    }
  } else {
    commissionCredited = true
  }

  // Credit PARENT commission (SF_ADMIN_COMM_ - works for both regular agent->admin and sub-agent->parent agent)
  if (parentCommissionUserId && parentCommissionAmount > 0) {
    const adminCommRef = `SF_ADMIN_COMM_${order.id}`
    const { data: existingAdminComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', parentCommissionUserId)
      .eq('type', 'credit')
      .or(`reference.eq.${adminCommRef},reference.ilike.SF_ADMIN_COMM_%${order.id}%`)
      .maybeSingle()

    if (existingAdminComm) {
      console.log(`Parent commission already credited: ${existingAdminComm.id}`)
    } else {
      const { data: adminCreditResult, error: adminCreditError } = await creditStorefrontCommission(
        supabase,
        parentCommissionUserId,
        parentCommissionAmount,
        adminCommRef,
      )

      if (adminCreditError) {
        if (!adminCreditError.message?.includes('duplicate') && !adminCreditError.message?.includes('already')) {
          console.error('Failed to credit parent commission:', adminCreditError)
        }
      } else if (!adminCreditResult?.already_processed) {
        console.log(`Parent ${parentCommissionUserId} credited commission: ${parentCommissionAmount}`)
        if (smsApiKey) {
          const { data: parentProfile } = await supabase
            .from('profiles')
            .select('phone_number, full_name')
            .eq('id', parentCommissionUserId)
            .maybeSingle()
          if (parentProfile?.phone_number) {
            const msg = `Commission Alert: You earned GHS ${parentCommissionAmount.toFixed(2)} from ${agent.full_name || 'agent'}'s ${bundleSizeGB}GB ${networkName} sale.`
            await sendSms(parentProfile.phone_number, msg, smsApiKey, senderId)
          }
        }
      }
    }
  }

  // Credit GRANDPARENT commission (SF_GP_COMM_ - only for sub-agent hierarchy)
  if (gpCommissionUserId && gpCommissionAmount > 0) {
    const gpCommRef = `SF_GP_COMM_${order.id}`
    const { data: existingGpComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', gpCommissionUserId)
      .eq('type', 'credit')
      .eq('source', 'storefront')
      .or(`reference.eq.${gpCommRef},reference.ilike.SF_GP_COMM_%${order.id}%`)
      .maybeSingle()

    if (existingGpComm) {
      console.log(`Grandparent commission already credited: ${existingGpComm.id}`)
    } else {
      const { data: gpCreditResult, error: gpCreditError } = await creditStorefrontCommission(
        supabase,
        gpCommissionUserId,
        gpCommissionAmount,
        gpCommRef,
      )

      if (gpCreditError) {
        if (!gpCreditError.message?.includes('duplicate') && !gpCreditError.message?.includes('already')) {
          console.error('Failed to credit grandparent commission:', gpCreditError)
        }
      } else if (!gpCreditResult?.already_processed) {
        console.log(`Grandparent ${gpCommissionUserId} credited commission: ${gpCommissionAmount}`)
        if (smsApiKey) {
          const { data: gpProfile } = await supabase
            .from('profiles')
            .select('phone_number')
            .eq('id', gpCommissionUserId)
            .maybeSingle()
          if (gpProfile?.phone_number) {
            const msg = `Sub-Agent Commission: GHS ${gpCommissionAmount.toFixed(2)} from sub-agent's ${bundleSizeGB}GB ${networkName} storefront sale.`
            await sendSms(gpProfile.phone_number, msg, smsApiKey, senderId)
          }
        }
      }
    }
  }

  // Update storefront order status
  await supabase
    .from('storefront_orders')
    .update({
      status: commissionCredited ? 'paid' : 'processing',
      commission_credited: commissionCredited,
    })
    .eq('id', order.id)

  // Send SMS notifications
  if (smsApiKey) {
    const beneficiaryMsg = `Your ${bundleSizeGB}GB ${networkName} data bundle order has been received! Delivery shortly. Thank you!`
    await sendSms(beneficiaryPhone, beneficiaryMsg, smsApiKey, senderId)

    if (agent.phone_number && commission > 0 && agent.phone_number !== beneficiaryPhone) {
      const agentMsg = `Hi ${agent.full_name || 'Agent'}, you earned GHS ${commission.toFixed(2)} from ${bundleSizeGB}GB ${networkName} sale to ${beneficiaryPhone}.`
      await sendSms(agent.phone_number, agentMsg, smsApiKey, senderId)
    }
  }

  console.log(`Data Order ${order.id} processed successfully`)
}

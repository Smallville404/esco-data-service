import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-token',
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
          ref: `storefront-${Date.now()}`,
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

  const alertMessage = `⚠️ COMMISSION ALERT: Failed to credit GHS ${amount.toFixed(2)} for storefront order ${orderId.slice(0, 8)}. Error: ${errorMessage.slice(0, 50)}. Check reconciliation.`

  for (const admin of superAdmins) {
    if (admin.phone_number) {
      await sendSms(admin.phone_number, alertMessage, smsApiKey, senderId)
    }
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  const startTime = Date.now()
  let logId: string | null = null
  let supabase: any = null

  async function logWebhook(params: {
    status: 'received' | 'processed' | 'failed' | 'rejected'
    responseStatus: number
    responseBody?: any
    errorMessage?: string
    externalRef?: string
    transactionId?: string
    payload?: any
  }) {
    if (!supabase) return
    try {
      const processingTime = Date.now() - startTime
      const logData = {
        source: 'moolre',
        endpoint: 'storefront-webhook',
        method: req.method,
        payload: params.payload,
        headers: Object.fromEntries([...req.headers.entries()].filter(([k]) => 
          !k.toLowerCase().includes('authorization') && !k.toLowerCase().includes('apikey')
        )),
        response_status: params.responseStatus,
        response_body: params.responseBody,
        processing_time_ms: processingTime,
        status: params.status,
        error_message: params.errorMessage,
        external_ref: params.externalRef,
        transaction_id: params.transactionId,
        ip_address: req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || 'unknown',
      }
      
      if (logId) {
        await supabase.from('webhook_logs').update(logData).eq('id', logId)
      } else {
        const { data } = await supabase.from('webhook_logs').insert(logData).select('id').single()
        logId = data?.id
      }
    } catch (e) {
      console.error('Failed to log webhook:', e)
    }
  }

  try {
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const MOOLRE_SMS_API_KEY = Deno.env.get('MOOLRE_SMS_API_KEY')
    const MOOLRE_SMS_SENDER_ID = Deno.env.get('MOOLRE_SMS_SENDER_ID') || 'DataStore'
    const MOOLRE_X_SECRET = Deno.env.get('MOOLRE_X_SECRET')

    supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!)

    const data = await req.json()
    console.log('Storefront webhook received:', JSON.stringify(data))

    await logWebhook({
      status: 'received',
      responseStatus: 200,
      payload: data,
      externalRef: data.data?.externalref,
      transactionId: data.data?.transactionid,
    })

    if (!data.data || data.status === undefined) {
      console.error('Invalid webhook payload - missing data or status')
      await logWebhook({
        status: 'rejected',
        responseStatus: 400,
        payload: data,
        errorMessage: 'Invalid payload - missing data or status',
        responseBody: { message: 'Invalid payload.' },
      })
      return new Response(
        JSON.stringify({ message: 'Invalid payload.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Verify webhook secret
    const webhookSecret = data.data?.secret
    if (!webhookSecret || webhookSecret !== MOOLRE_X_SECRET) {
      console.error('Webhook DENIED - Invalid or missing secret in payload')
      await logWebhook({
        status: 'rejected',
        responseStatus: 401,
        payload: data,
        externalRef: data.data?.externalref,
        errorMessage: 'Unauthorized - Invalid or missing webhook secret',
        responseBody: { message: 'Unauthorized. Invalid webhook secret.' },
      })
      return new Response(
        JSON.stringify({ message: 'Unauthorized. Invalid webhook secret.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    console.log('Webhook secret verified successfully')

    const externalRef = data.data?.externalref
    const transactionId = data.data?.transactionid
    const paidAmount = parseFloat(data.data?.value || '0')
    const payerPhone = data.data?.payer

    console.log(`Processing webhook - ref: ${externalRef}, txId: ${transactionId}, amount: ${paidAmount}`)

    // Handle Instant Topup (prefix: Instant_)
    if (externalRef?.startsWith('Instant_')) {
      console.log('Processing Instant Topup via webhook')
      
      if (data.status === 1) {
        const refParts = externalRef.split('_')
        const userId = refParts[1]
        
        console.log(`Instant topup - User: ${userId}, Amount: ${paidAmount}`)

        const { data: creditResult, error: creditError } = await supabase.rpc('credit_wallet', {
          p_user_id: userId,
          p_amount: paidAmount,
          p_reference: `Wallet topup via MoMo`,
          p_idempotency_key: externalRef,
          p_description: `Instant Top-up credited via webhook - GHC${paidAmount.toFixed(2)}`,
        })

        if (creditError) {
          console.error('Failed to credit wallet via webhook:', creditError)
          return new Response(
            JSON.stringify({ message: 'Failed to credit wallet.', error: creditError.message }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }

        if (creditResult?.already_processed) {
          console.log('Transaction already processed (idempotency check passed)')
        } else {
          console.log(`Wallet credited successfully for user ${userId}: GHC${paidAmount}`)
        }

        return new Response(
          JSON.stringify({ message: 'Instant topup processed successfully.' }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      } else {
        console.log('Instant topup payment failed, status:', data.status)
        
        await supabase
          .from('transactions')
          .update({ 
            status: 'failed',
            description: 'Payment failed/declined'
          })
          .eq('reference', externalRef)
          .eq('status', 'pending')

        return new Response(
          JSON.stringify({ message: 'Instant topup marked as failed.' }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
    }

    // Check for STOREFRONT order reference (both new short format SF_ and legacy order_STOREFRONT_)
    if (!externalRef?.startsWith('SF_') && !externalRef?.startsWith('order_STOREFRONT_')) {
      console.log('Not a storefront or instant topup order, ignoring')
      return new Response(
        JSON.stringify({ message: 'Unrecognized order type.' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // For new short refs (SF_), we determine order type from the payment intent, not the ref
    // For legacy refs (order_STOREFRONT_), we parse the ref for backward compatibility
    const isLegacyRef = externalRef.startsWith('order_STOREFRONT_')
    const refParts = externalRef.split('_')
    console.log('Reference parts:', refParts)

    // isAfaOrder will be determined from DB intent data below, after claiming
    let isAfaOrder = isLegacyRef ? refParts[2] === 'AFA' : false
    
    if (data.status === 1) {
      // ============================================================
      // PAYMENT SUCCESSFUL - CREATE ORDER FROM PAYMENT INTENT
      // This is the NEW architecture: orders only created after payment
      // CRITICAL: Uses atomic update for race-condition prevention
      // ============================================================
      console.log('Payment successful, attempting atomic claim of payment intent...')

      // ATOMIC CLAIM: Only proceed if we can successfully update from 'pending' to 'paid'
      // This prevents race conditions between webhook and cron
      const { data: claimedIntent, error: claimError } = await supabase
        .from('storefront_payment_intents')
        .update({ payment_status: 'paid', moolre_transaction_id: transactionId })
        .eq('payment_reference', externalRef)
        .eq('payment_status', 'pending') // CRITICAL: Only claim if still pending
        .select()
        .maybeSingle()

      if (claimError) {
        console.error('Error claiming payment intent:', claimError)
        await logWebhook({
          status: 'failed',
          responseStatus: 500,
          payload: data,
          externalRef,
          errorMessage: `Failed to claim intent: ${claimError.message}`,
        })
        return new Response(
          JSON.stringify({ message: 'Failed to process payment.' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      if (!claimedIntent) {
        // Intent not found OR already claimed (paid/failed/expired)
        // Check if order already exists (for idempotent response)
        const { data: existingOrder } = await supabase
          .from('storefront_orders')
          .select('id, status, payment_status, commission_credited')
          .eq('payment_reference', externalRef)
          .maybeSingle()

        if (existingOrder) {
          console.log(`Order already exists: ${existingOrder.id}, commission_credited: ${existingOrder.commission_credited}`)
          await logWebhook({
            status: 'processed',
            responseStatus: 200,
            payload: data,
            externalRef,
            responseBody: { message: 'Order already processed (idempotent).' },
          })
          return new Response(
            JSON.stringify({ message: 'Order already processed.' }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }

        // Check if intent exists but was already claimed
        const { data: existingIntent } = await supabase
          .from('storefront_payment_intents')
          .select('*')
          .eq('payment_reference', externalRef)
          .maybeSingle()

        if (existingIntent?.payment_status === 'paid') {
          // CRITICAL FIX: Don't just return - check if order exists after a brief wait
          // The original claimer may have failed between claiming and creating order
          console.log('Intent already claimed - checking if order was created...')
          
          // Wait briefly for the other process to complete
          await new Promise(resolve => setTimeout(resolve, 1500))
          
          // Check again if order exists
          const { data: orderAfterWait } = await supabase
            .from('storefront_orders')
            .select('id, commission_credited')
            .eq('payment_reference', externalRef)
            .maybeSingle()
          
          if (orderAfterWait) {
            console.log(`Order found after wait: ${orderAfterWait.id}`)
            return new Response(
              JSON.stringify({ message: 'Order already processed.' }),
              { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          }
          
          // Order still not created - we need to create it as recovery
          console.log('⚠️ RECOVERY: Intent was claimed but order not created, taking over...')
          
          // Proceed with order creation using the existing claimed intent
          // Update the intent with this transaction ID if missing
          if (!existingIntent.moolre_transaction_id) {
            await supabase
              .from('storefront_payment_intents')
              .update({ moolre_transaction_id: transactionId })
              .eq('id', existingIntent.id)
          }
          
          // Use existingIntent as claimedIntent and continue processing
          const recoveredIntent = existingIntent
          
          // Create the order from recovered intent
          const { data: recoveryOrder, error: recoveryError } = await supabase
            .from('storefront_orders')
            .insert({
              agent_id: recoveredIntent.agent_id,
              customer_phone: recoveredIntent.customer_phone,
              customer_name: recoveredIntent.customer_name,
              order_type: recoveredIntent.order_type,
              product_details: recoveredIntent.product_details,
              amount: recoveredIntent.amount,
              status: 'processing',
              payment_status: 'paid',
              payment_reference: recoveredIntent.payment_reference,
              moolre_transaction_id: transactionId,
            })
            .select()
            .single()

          if (recoveryError) {
            if (recoveryError.code === '23505') {
              console.log('Order created by concurrent process during recovery')
              return new Response(
                JSON.stringify({ message: 'Order processed by concurrent request.' }),
                { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
              )
            }
            console.error('Recovery order creation failed:', recoveryError)
            return new Response(
              JSON.stringify({ message: 'Recovery failed.' }),
              { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          }

          console.log(`Recovery order created: ${recoveryOrder.id}`)
          
          const recoveryIsAfa = recoveredIntent.order_type === 'afa' || recoveredIntent.order_type === 'afa_registration'
          const recoveryIsChecker = recoveredIntent.order_type === 'result_checker'

          // Process the recovered order
          if (recoveryIsAfa) {
            await processAfaOrder(supabase, recoveryOrder, refParts, transactionId, MOOLRE_SMS_API_KEY, MOOLRE_SMS_SENDER_ID, logWebhook, data)
          } else if (recoveryIsChecker) {
            await processCheckerOrder(supabase, recoveryOrder, transactionId, MOOLRE_SMS_API_KEY, MOOLRE_SMS_SENDER_ID, logWebhook, data)
          } else {
            await processDataBundleOrder(supabase, recoveryOrder, refParts, transactionId, MOOLRE_SMS_API_KEY, MOOLRE_SMS_SENDER_ID, logWebhook, data)
          }

          return new Response(
            JSON.stringify({ message: 'Order recovered and processed successfully.' }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }

        console.error(`⚠️ Payment intent not found for ref ${externalRef}`)
        await logWebhook({
          status: 'rejected',
          responseStatus: 200,
          payload: data,
          externalRef,
          errorMessage: `Payment intent not found - possibly legacy order`,
        })
        
        // May be a legacy order - let cron handle it
        return new Response(
          JSON.stringify({ message: 'Payment intent not found - will be processed by cron.' }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      // Successfully claimed the intent - we are the sole processor
      console.log(`Successfully claimed payment intent ${claimedIntent.id}`)

      // Determine order type from intent data (works for both short and legacy refs)
      isAfaOrder = claimedIntent.order_type === 'afa' || claimedIntent.order_type === 'afa_registration'
      const isCheckerOrder = claimedIntent.order_type === 'result_checker'

      // Create the actual order from the claimed intent
      // Double-check no order exists (belt and suspenders)
      const { data: existingOrderCheck } = await supabase
        .from('storefront_orders')
        .select('id, commission_credited')
        .eq('payment_reference', externalRef)
        .maybeSingle()

      if (existingOrderCheck) {
        console.log(`Order already exists from prior processing: ${existingOrderCheck.id}`)
        if (existingOrderCheck.commission_credited) {
          return new Response(
            JSON.stringify({ message: 'Order already fully processed.' }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        // Continue to potentially retry commission crediting
      }

      let storefrontOrder = existingOrderCheck
      if (!storefrontOrder) {
        const { data: newOrder, error: orderError } = await supabase
          .from('storefront_orders')
          .insert({
            agent_id: claimedIntent.agent_id,
            customer_phone: claimedIntent.customer_phone,
            customer_name: claimedIntent.customer_name,
            order_type: claimedIntent.order_type,
            product_details: claimedIntent.product_details,
            amount: claimedIntent.amount,
            status: 'processing',
            payment_status: 'paid',
            payment_reference: claimedIntent.payment_reference,
            moolre_transaction_id: transactionId,
          })
          .select()
          .single()

        if (orderError) {
          // Check if it's a unique constraint violation (order already exists)
          if (orderError.code === '23505') {
            console.log('Order created by concurrent process, fetching...')
            const { data: concurrentOrder } = await supabase
              .from('storefront_orders')
              .select('*')
              .eq('payment_reference', externalRef)
              .single()
            storefrontOrder = concurrentOrder
          } else {
            console.error('Failed to create order from payment intent:', orderError)
            await logWebhook({
              status: 'failed',
              responseStatus: 500,
              payload: data,
              externalRef,
              errorMessage: `Failed to create order: ${orderError.message}`,
            })
            return new Response(
              JSON.stringify({ message: 'Failed to create order.' }),
              { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          }
        } else {
          storefrontOrder = newOrder
          console.log(`Order created: ${storefrontOrder.id}`)
        }
      }

      // Now process the order (AFA, Result Checker, or Data Bundle)
      if (isAfaOrder) {
        await processAfaOrder(supabase, storefrontOrder, refParts, transactionId, MOOLRE_SMS_API_KEY, MOOLRE_SMS_SENDER_ID, logWebhook, data)
      } else if (isCheckerOrder) {
        await processCheckerOrder(supabase, storefrontOrder, transactionId, MOOLRE_SMS_API_KEY, MOOLRE_SMS_SENDER_ID, logWebhook, data)
      } else {
        await processDataBundleOrder(supabase, storefrontOrder, refParts, transactionId, MOOLRE_SMS_API_KEY, MOOLRE_SMS_SENDER_ID, logWebhook, data)
      }

      return new Response(
        JSON.stringify({ message: 'Order processed successfully.' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )

    } else {
      // Payment failed
      console.log('Payment failed, status:', data.status)

      // Update payment intent as failed
      await supabase
        .from('storefront_payment_intents')
        .update({ payment_status: 'failed' })
        .eq('payment_reference', externalRef)

      // If there's an existing order (shouldn't be in new flow), mark it failed
      await supabase
        .from('storefront_orders')
        .update({ payment_status: 'failed', status: 'failed' })
        .eq('payment_reference', externalRef)

      await logWebhook({
        status: 'failed',
        responseStatus: 200,
        payload: data,
        externalRef,
        transactionId,
        errorMessage: `Payment failed with status: ${data.status}`,
        responseBody: { message: 'Payment marked as failed.' },
      })

      return new Response(
        JSON.stringify({ message: 'Payment marked as failed.' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    console.error('Storefront webhook error:', errorMessage)
    
    if (supabase) {
      try {
        await supabase.from('webhook_logs').insert({
          source: 'moolre',
          endpoint: 'storefront-webhook',
          method: req.method,
          status: 'failed',
          error_message: errorMessage,
          response_status: 500,
          processing_time_ms: Date.now() - startTime,
          ip_address: req.headers.get('x-forwarded-for') || 'unknown',
        })
      } catch (e) {
        console.error('Failed to log error:', e)
      }
    }
    
    return new Response(
      JSON.stringify({ message: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})

// ============================================================
// PROCESS RESULT CHECKER ORDER
// ============================================================
async function processCheckerOrder(
  supabase: any,
  storefrontOrder: any,
  transactionId: string,
  smsApiKey: string | undefined,
  smsSenderId: string,
  logWebhook: any,
  data: any
) {
  const agentId = storefrontOrder.agent_id
  const customerPhone = storefrontOrder.customer_phone
  const sellPrice = parseFloat(storefrontOrder.amount)

  const rawPD = storefrontOrder.product_details
  const pd = Array.isArray(rawPD) ? (rawPD[0]?.details || rawPD[0] || {}) : (rawPD || {})
  const examType = (pd.examType || pd.exam_type || 'WASSCE').toString().toUpperCase()

  console.log(`Checker Order - Agent: ${agentId}, Customer: ${customerPhone}, Exam: ${examType}, Price: ${sellPrice}`)

  const { data: agent, error: agentError } = await supabase
    .from('profiles')
    .select('id, full_name, phone_number, role')
    .eq('id', agentId)
    .single()

  if (agentError || !agent) {
    throw new Error('Agent not found')
  }

  const { data: allSettings } = await supabase
    .from('admin_result_checker_settings')
    .select('admin_id, wassce_price, bece_price')

  const pinSource = allSettings?.find((s: { admin_id: string }) => s.admin_id !== agentId) ?? allSettings?.[0]
  if (!pinSource?.admin_id) {
    throw new Error('Result checker stock source not configured')
  }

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
    console.error('No checker PIN available:', pinError)
    await supabase
      .from('storefront_orders')
      .update({ status: 'failed', commission_error: 'No PINs available' })
      .eq('id', storefrontOrder.id)
    throw new Error(`No ${examType} checker PINs available`)
  }

  const { data: creditResult, error: creditError } = await supabase.rpc('credit_wallet', {
    p_user_id: pinSource.admin_id,
    p_amount: ownerCost,
    p_reference: `Storefront Checker: ${examType} ${storefrontOrder.id}`,
    p_initiated_by: agentId,
  })

  if (creditError) {
    console.error('Failed to credit admin wallet for checker:', creditError)
    throw new Error('Failed to credit platform wallet')
  }

  const creditData = typeof creditResult === 'string' ? JSON.parse(creditResult) : creditResult
  if (!creditData?.success) {
    throw new Error(creditData?.error || 'Failed to credit platform wallet')
  }

  const { error: pinUpdateError } = await supabase
    .from('result_checker_pins')
    .update({
      status: 'sold',
      sold_at: new Date().toISOString(),
    })
    .eq('id', availablePin.id)

  if (pinUpdateError) {
    throw new Error('Failed to reserve checker PIN')
  }

  await supabase.from('result_checker_sales').insert({
    pin_id: availablePin.id,
    agent_id: agentId,
    admin_id: pinSource.admin_id,
    exam_type: examType,
    amount: sellPrice,
    admin_wallet_transaction_id: creditData.transaction_id,
  })

  const commission = Math.max(0, sellPrice - ownerCost)
  let commissionCredited = storefrontOrder.commission_credited || false
  let commissionError: string | null = null

  if (commission > 0 && !commissionCredited) {
    const commissionRef = `SF_COMM_CHECKER_${storefrontOrder.id}`
    const { data: existingComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', agentId)
      .eq('type', 'credit')
      .eq('source', 'storefront')
      .or(`reference.eq.${commissionRef},reference.ilike.SF_COMM_CHECKER_%${storefrontOrder.id}%`)
      .maybeSingle()

    if (existingComm) {
      commissionCredited = true
    } else {
      const { data: commResult, error: commErr } = await supabase.rpc('credit_wallet_commission', {
        p_user_id: agentId,
        p_amount: commission,
        p_reference: commissionRef,
      })

      if (commErr) {
        commissionError = commErr.message
        await notifySuperAdminsOfFailure(supabase, smsApiKey, smsSenderId, storefrontOrder.id, agentId, commission, commErr.message)
      } else if (commResult?.already_processed) {
        commissionCredited = true
      } else {
        commissionCredited = true
      }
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
      commission_error: commissionError,
    })
    .eq('id', storefrontOrder.id)

  if (smsApiKey) {
    const customerMsg = `Your ${examType} Result Checker PIN: ${availablePin.pin}, Serial: ${availablePin.serial_number}. Thank you for your purchase!`
    await sendSms(customerPhone, customerMsg, smsApiKey, smsSenderId)

    if (agent.phone_number && commission > 0) {
      const agentMsg = `Commission Alert: You earned GHS ${commission.toFixed(2)} from a ${examType} Result Checker sale.`
      await sendSms(agent.phone_number, agentMsg, smsApiKey, smsSenderId)
    }
  }

  await logWebhook({
    status: 'processed',
    responseStatus: 200,
    payload: data,
    externalRef: storefrontOrder.payment_reference,
    transactionId,
    responseBody: { message: 'Result checker order processed successfully.' },
  })
}

// ============================================================
// PROCESS AFA ORDER
// ============================================================
async function processAfaOrder(
  supabase: any,
  storefrontOrder: any,
  refParts: string[],
  transactionId: string,
  smsApiKey: string | undefined,
  smsSenderId: string,
  logWebhook: any,
  data: any
) {
  // Extract data from storefrontOrder (DB record) instead of parsing ref string
  const agentId = storefrontOrder.agent_id
  const customerPhone = storefrontOrder.customer_phone
  const price = parseFloat(storefrontOrder.amount)
  const customerName = storefrontOrder.customer_name || ''
  
  // Extract AFA-specific details from product_details JSON
  const rawPD = storefrontOrder.product_details
  const pd = Array.isArray(rawPD) ? (rawPD[0]?.details || rawPD[0] || {}) : (rawPD || {})
  const cardId = pd.cardId || pd.card_id || refParts[7] || 'PENDING'
  const cardType = pd.cardType || pd.card_type || refParts[8] || 'Unknown'
  const region = pd.region || refParts[9] || 'Unknown'
  const occupation = pd.occupation || refParts[10] || 'Unknown'

  console.log(`AFA Order - Agent: ${agentId}, Customer: ${customerPhone}, Price: ${price}`)

  const { data: agent, error: agentError } = await supabase
    .from('profiles')
    .select('id, full_name, phone_number, parent_id, business_name, pricing_tier, role')
    .eq('id', agentId)
    .single()

  if (agentError || !agent) {
    console.error('Agent not found:', agentId, agentError)
    throw new Error('Agent not found')
  }

  const isAdminStorefront = agent.role === 'admin' || agent.role === 'super_admin'

  // Get AFA tier pricing
  const { data: tierPricing } = await supabase
    .from('afa_tier_pricing')
    .select('price, pricing_tier')
    .eq('is_active', true)
    .limit(10)

  let ownerCost = 20
  if (isAdminStorefront) {
    const adminTier = agent.pricing_tier || 'customer'
    const tierPrice = tierPricing?.find((t: any) => t.pricing_tier === adminTier)
    if (tierPrice) ownerCost = tierPrice.price
  } else if (agent.parent_id && tierPricing) {
    // Check if this is a sub-agent (parent is also an agent)
    const { data: parentProfile } = await supabase
      .from('profiles')
      .select('pricing_tier, parent_id, role')
      .eq('id', agent.parent_id)
      .maybeSingle()
    
    const isSubAgent = parentProfile?.role === 'agent'
    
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
    
    // For sub-agents, calculate parent agent + grandparent admin commission
    if (isSubAgent && parentProfile?.parent_id) {
      const grandparentId = parentProfile.parent_id
      
      // Get parent agent's AFA cost
      const { data: parentAfaPricing } = await supabase
        .from('agent_afa_pricing')
        .select('price')
        .eq('agent_id', agent.parent_id)
        .eq('is_active', true)
        .maybeSingle()
      
      let parentAgentCost = parentAfaPricing?.price
      if (!parentAgentCost) {
        const parentTier = parentProfile.pricing_tier || 'subscriber'
        const parentTierPrice = tierPricing.find((t: any) => t.pricing_tier === parentTier)
        parentAgentCost = parentTierPrice?.price || 20
      }
      
      // Parent agent margin = sub-agent cost (ownerCost) - parent agent's cost
      const parentAgentMargin = Math.max(0, ownerCost - parentAgentCost)
      if (parentAgentMargin > 0) {
        ;(storefrontOrder as any)._afaParentAgentId = agent.parent_id
        ;(storefrontOrder as any)._afaParentAgentCommission = parentAgentMargin
      }
      
      // Get grandparent admin's AFA cost
      const { data: gpProfile } = await supabase
        .from('profiles')
        .select('pricing_tier')
        .eq('id', grandparentId)
        .maybeSingle()
      
      const gpTier = gpProfile?.pricing_tier || 'customer'
      const gpTierPrice = tierPricing.find((t: any) => t.pricing_tier === gpTier)
      const grandparentCost = gpTierPrice?.price || 20
      
      const grandparentCommission = Math.max(0, parentAgentCost - grandparentCost)
      if (grandparentCommission > 0) {
        ;(storefrontOrder as any)._afaGrandparentId = grandparentId
        ;(storefrontOrder as any)._afaGrandparentCommission = grandparentCommission
      }
      
      console.log(`AFA Sub-agent hierarchy: ownerCost=${ownerCost}, parentCost=${parentAgentCost}, gpCost=${grandparentCost}`)
      console.log(`AFA Margins: parentAgent=${parentAgentMargin}, grandparent=${grandparentCommission}`)
    } else if (!isSubAgent && agent.parent_id) {
      // REGULAR AGENT: parent is admin - calculate admin's margin
      const adminTier = parentProfile?.pricing_tier || 'customer'
      const adminTierPrice = tierPricing.find((t: any) => t.pricing_tier === adminTier)
      const adminCost = adminTierPrice?.price || 20
      
      const adminMargin = Math.max(0, ownerCost - adminCost)
      if (adminMargin > 0) {
        ;(storefrontOrder as any)._afaAdminId = agent.parent_id
        ;(storefrontOrder as any)._afaAdminCommission = adminMargin
      }
      
      console.log(`AFA Regular agent: ownerCost=${ownerCost}, adminCost=${adminCost}, adminMargin=${adminMargin}`)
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
    // Resolve admin_id: admin sees own orders, regular agent -> parent admin, sub-agent -> grandparent admin
    let resolvedAdminId: string | null = null
    if (isAdminStorefront) {
      resolvedAdminId = agentId // Admin's own storefront - they see their own orders
    } else if (agent.parent_id) {
      // Check if parent is an agent (sub-agent case) - resolve to grandparent
      const { data: parentCheck } = await supabase
        .from('profiles')
        .select('role, parent_id')
        .eq('id', agent.parent_id)
        .maybeSingle()
      if (parentCheck?.role === 'agent' && parentCheck?.parent_id) {
        resolvedAdminId = parentCheck.parent_id // Grandparent admin
      } else {
        resolvedAdminId = agent.parent_id // Direct parent admin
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
      status: 'processing',
      source: 'storefront',
    })
  }

  // Credit commission
  // CRITICAL: Check commission_credited flag FIRST - this is the source of truth
  let commissionCredited = storefrontOrder.commission_credited || false
  let commissionError: string | null = null

  if (commission > 0 && !commissionCredited) {
    // CRITICAL: Use consistent format - SF_COMM_AFA_{order.id}
    const commissionRef = `SF_COMM_AFA_${storefrontOrder.id}`
    
    // ENHANCED idempotency check - match BOTH exact and partial patterns for legacy support
    const { data: existingComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', agentId)
      .eq('type', 'credit')
      .eq('source', 'storefront')
      .or(`reference.eq.${commissionRef},reference.ilike.SF_COMM_AFA_%${storefrontOrder.id}%`)
      .maybeSingle()

    if (existingComm) {
      console.log(`AFA Commission already credited for this order: ${existingComm.id}`)
      commissionCredited = true
    } else {
      const { data: creditResult, error: creditError } = await supabase.rpc('credit_wallet_commission', {
        p_user_id: agentId,
        p_amount: commission,
        p_reference: commissionRef,
      })

      if (creditError) {
        if (creditError.message?.includes('duplicate') || creditError.message?.includes('already')) {
          console.log('AFA Commission already credited (RPC idempotency)')
          commissionCredited = true
        } else {
          console.error('Failed to credit AFA commission:', creditError)
          commissionError = creditError.message
          await notifySuperAdminsOfFailure(supabase, smsApiKey, smsSenderId, storefrontOrder.id, agentId, commission, commissionError || 'Unknown')
        }
      } else if (creditResult?.already_processed) {
        console.log('AFA Commission already credited (RPC returned already_processed)')
        commissionCredited = true
      } else {
        console.log(`Agent ${agentId} credited with AFA commission: ${commission}`)
        commissionCredited = true
      }
    }
  } else {
    commissionCredited = true
  }

  // CASCADING: Credit PARENT AGENT for AFA sub-agent storefront sales
  const afaParentId = (storefrontOrder as any)._afaParentAgentId
  const afaParentComm = (storefrontOrder as any)._afaParentAgentCommission
  if (afaParentId && afaParentComm > 0) {
    const parentCommRef = `SF_ADMIN_COMM_AFA_${storefrontOrder.id}`
    
    const { data: existingParentComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', afaParentId)
      .eq('type', 'credit')
      .or(`reference.eq.${parentCommRef},reference.ilike.SF_ADMIN_COMM_AFA_%${storefrontOrder.id}%`)
      .maybeSingle()

    if (!existingParentComm) {
      const { error: parentCreditError } = await supabase.rpc('credit_wallet_commission', {
        p_user_id: afaParentId,
        p_amount: afaParentComm,
        p_reference: parentCommRef,
      })

      if (parentCreditError && !parentCreditError.message?.includes('duplicate') && !parentCreditError.message?.includes('already')) {
        console.error('Failed to credit AFA parent agent commission:', parentCreditError)
      } else {
        console.log(`Parent agent ${afaParentId} credited with AFA commission: ${afaParentComm}`)
        
        if (smsApiKey) {
          const { data: parentAgentProfile } = await supabase
            .from('profiles')
            .select('phone_number, full_name')
            .eq('id', afaParentId)
            .maybeSingle()
          
          if (parentAgentProfile?.phone_number) {
            const parentMsg = `Commission Alert: You earned GHS ${afaParentComm.toFixed(2)} from sub-agent ${agent.full_name || 'agent'}'s AFA Registration sale.`
            await sendSms(parentAgentProfile.phone_number, parentMsg, smsApiKey, smsSenderId)
          }
        }
      }
    }
  }

  // CASCADING: Credit grandparent admin for AFA sub-agent storefront sales
  const afaGpId = (storefrontOrder as any)._afaGrandparentId
  const afaGpComm = (storefrontOrder as any)._afaGrandparentCommission
  if (afaGpId && afaGpComm > 0) {
    const gpCommRef = `SF_GP_COMM_AFA_${storefrontOrder.id}`
    
    const { data: existingGpComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', afaGpId)
      .eq('type', 'credit')
      .eq('source', 'storefront')
      .or(`reference.eq.${gpCommRef},reference.ilike.SF_GP_COMM_AFA_%${storefrontOrder.id}%`)
      .maybeSingle()

    if (!existingGpComm) {
      const { error: gpCreditError } = await supabase.rpc('credit_wallet_commission', {
        p_user_id: afaGpId,
        p_amount: afaGpComm,
        p_reference: gpCommRef,
      })

      if (gpCreditError && !gpCreditError.message?.includes('duplicate') && !gpCreditError.message?.includes('already')) {
        console.error('Failed to credit AFA grandparent commission:', gpCreditError)
      } else {
        console.log(`Grandparent admin ${afaGpId} credited with AFA commission: ${afaGpComm}`)
        
        if (smsApiKey) {
          const { data: gpProfile } = await supabase
            .from('profiles')
            .select('phone_number')
            .eq('id', afaGpId)
            .maybeSingle()
          
          if (gpProfile?.phone_number) {
            const gpMsg = `Sub-Agent Commission: GHS ${afaGpComm.toFixed(2)} from sub-agent's AFA Registration storefront sale.`
            await sendSms(gpProfile.phone_number, gpMsg, smsApiKey, smsSenderId)
          }
        }
      }
    }
  }

  // CASCADING: Credit ADMIN commission for regular agent AFA storefront sales
  const afaAdminId = (storefrontOrder as any)._afaAdminId
  const afaAdminComm = (storefrontOrder as any)._afaAdminCommission
  if (afaAdminId && afaAdminComm > 0) {
    const adminCommRef = `SF_ADMIN_COMM_AFA_${storefrontOrder.id}`
    
    const { data: existingAdminComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', afaAdminId)
      .eq('type', 'credit')
      .or(`reference.eq.${adminCommRef},reference.ilike.SF_ADMIN_COMM_AFA_%${storefrontOrder.id}%`)
      .maybeSingle()

    if (!existingAdminComm) {
      const { error: adminCreditError } = await supabase.rpc('credit_wallet_commission', {
        p_user_id: afaAdminId,
        p_amount: afaAdminComm,
        p_reference: adminCommRef,
      })

      if (adminCreditError && !adminCreditError.message?.includes('duplicate') && !adminCreditError.message?.includes('already')) {
        console.error('Failed to credit AFA admin commission:', adminCreditError)
      } else {
        console.log(`Admin ${afaAdminId} credited with AFA commission: ${afaAdminComm}`)
        
        if (smsApiKey) {
          const { data: adminProfile } = await supabase
            .from('profiles')
            .select('phone_number, full_name')
            .eq('id', afaAdminId)
            .maybeSingle()
          
          if (adminProfile?.phone_number) {
            const adminMsg = `Commission Alert: You earned GHS ${afaAdminComm.toFixed(2)} from ${agent.full_name || 'agent'}'s AFA Registration sale.`
            await sendSms(adminProfile.phone_number, adminMsg, smsApiKey, smsSenderId)
          }
        }
      }
    }
  }

  await supabase
    .from('storefront_orders')
    .update({ 
      status: 'completed',
      commission_credited: commissionCredited,
      commission_error: commissionError 
    })
    .eq('id', storefrontOrder.id)

  // Send SMS
  if (smsApiKey) {
    const customerMsg = `Your AFA Registration has been received! Card ID: ${cardId}. Processing shortly. Thank you!`
    await sendSms(customerPhone, customerMsg, smsApiKey, smsSenderId)

    if (agent.phone_number && commission > 0) {
      const agentMsg = `Commission Alert: You earned GHS ${commission.toFixed(2)} from AFA Registration for ${customerName}.`
      await sendSms(agent.phone_number, agentMsg, smsApiKey, smsSenderId)
    }
  }

  await logWebhook({
    status: 'processed',
    responseStatus: 200,
    payload: data,
    externalRef: storefrontOrder.payment_reference,
    transactionId,
    responseBody: { message: 'AFA order processed successfully.' },
  })
}

// ============================================================
// PROCESS DATA BUNDLE ORDER
// ============================================================
async function processDataBundleOrder(
  supabase: any,
  storefrontOrder: any,
  refParts: string[],
  transactionId: string,
  smsApiKey: string | undefined,
  smsSenderId: string,
  logWebhook: any,
  data: any
) {
  // Extract data from storefrontOrder (DB record) instead of parsing ref string
  const agentId = storefrontOrder.agent_id
  const beneficiaryPhone = storefrontOrder.customer_phone
  const price = parseFloat(storefrontOrder.amount)
  
  // Extract bundle details from product_details JSON
  const rawPD = storefrontOrder.product_details
  const pd = Array.isArray(rawPD) ? (rawPD[0]?.details || rawPD[0] || {}) : (rawPD || {})
  const bundleSizeGB = pd.sizeGb || pd.size_gb || pd.bundle_value || 1
  const bundleSizeMB = Math.round(bundleSizeGB * 1000)
  const networkName = pd.networkName || pd.network_name || refParts[7] || 'Unknown'
  const payerPhone = pd.payerPhone || pd.payer_phone || refParts[8] || beneficiaryPhone

  console.log(`Data Order - Agent: ${agentId}, Beneficiary: ${beneficiaryPhone}, Size: ${bundleSizeGB}GB, Price: ${price}`)

  const { data: agent, error: agentError } = await supabase
    .from('profiles')
    .select('id, full_name, phone_number, parent_id, business_name, pricing_tier, role')
    .eq('id', agentId)
    .single()

  if (agentError || !agent) {
    console.error('Agent not found:', agentId, agentError)
    throw new Error('Agent not found')
  }

  const isAdminStorefront = agent.role === 'admin' || agent.role === 'super_admin'

  // Find the data plan
  const { data: dataPlans } = await supabase
    .from('data_plans')
    .select(`id, size_gb, base_price, network_id, networks (name)`)
    .eq('size_gb', bundleSizeGB)
    .eq('is_active', true)

  let ownerCostPrice = price
  let planId = null
  let adminCommission = 0
  
  if (dataPlans && dataPlans.length > 0) {
    const matchingPlan = dataPlans.find((p: any) => 
      p.networks?.name?.toLowerCase().includes(networkName.toLowerCase()) ||
      networkName.toLowerCase().includes(p.networks?.name?.toLowerCase() || '')
    )
    
    const plan = matchingPlan || dataPlans[0]
    planId = plan.id
    
    // Check if this is MTN and get effective price (considering Sunday pricing)
    const isMtnNetwork = plan.networks?.name?.toLowerCase().includes('mtn')
    
    if (isAdminStorefront) {
      const adminTier = agent.pricing_tier || 'customer'
      
      if (isMtnNetwork) {
        // Use get_effective_mtn_price for Sunday pricing support
        const { data: effectivePrice } = await supabase.rpc('get_effective_mtn_price', {
          p_plan_id: plan.id,
          p_pricing_tier: adminTier,
        })
        ownerCostPrice = effectivePrice ?? plan.base_price
      } else {
        const { data: adminTierPricing } = await supabase
          .from('data_plan_tier_pricing')
          .select('price')
          .eq('plan_id', plan.id)
          .eq('pricing_tier', adminTier)
          .maybeSingle()
        
        ownerCostPrice = adminTierPricing?.price || plan.base_price
      }
    } else {
      // Agent/Sub-agent storefront - resolve cost price
      // First check if parent is an agent (sub-agent case) or admin
      const { data: parentProfile } = await supabase
        .from('profiles')
        .select('pricing_tier, parent_id, role')
        .eq('id', agent.parent_id)
        .maybeSingle()
      
      const parentRole = parentProfile?.role
      const isSubAgent = parentRole === 'agent'
      
      if (isSubAgent) {
        // SUB-AGENT: parent is an agent, grandparent is the admin
        // Sub-agent cost = what parent agent charges them (agent_pricing from parent)
        const subAgentTier = agent.pricing_tier || 'subscriber'
        
        // FIXED: Query agent_pricing from PARENT AGENT, not data_plan_tier_pricing
        const { data: subAgentPricingFromParent } = await supabase
          .from('agent_pricing')
          .select('agent_price')
          .eq('plan_id', plan.id)
          .eq('admin_id', agent.parent_id)
          .eq('pricing_tier', subAgentTier)
          .maybeSingle()
        
        if (subAgentPricingFromParent?.agent_price) {
          ownerCostPrice = subAgentPricingFromParent.agent_price
        } else {
          // Fallback: check grandparent's agent_pricing for this tier
          const grandparentId = parentProfile?.parent_id
          if (grandparentId) {
            const { data: gpAgentPricing } = await supabase
              .from('agent_pricing')
              .select('agent_price')
              .eq('plan_id', plan.id)
              .eq('admin_id', grandparentId)
              .eq('pricing_tier', subAgentTier)
              .maybeSingle()
            ownerCostPrice = gpAgentPricing?.agent_price || plan.base_price
          } else {
            ownerCostPrice = plan.base_price
          }
        }

        // Calculate parent agent's margin (adminCommission) and grandparent margin
        const parentTier = parentProfile?.pricing_tier || 'subscriber'
        const gpAdminId = parentProfile?.parent_id
        if (gpAdminId) {
          const { data: grandparentProfile } = await supabase
            .from('profiles')
            .select('pricing_tier')
            .eq('id', gpAdminId)
            .maybeSingle()

          // Parent agent's cost = what grandparent admin charges the parent agent
          const { data: parentAgentPricing } = await supabase
            .from('agent_pricing')
            .select('agent_price')
            .eq('plan_id', plan.id)
            .eq('admin_id', gpAdminId)
            .eq('pricing_tier', parentTier)
            .maybeSingle()

          let parentAgentCost = parentAgentPricing?.agent_price
          if (!parentAgentCost) {
            const { data: gpTierPricing } = await supabase
              .from('data_plan_tier_pricing')
              .select('price')
              .eq('plan_id', plan.id)
              .eq('pricing_tier', parentTier)
              .maybeSingle()
            parentAgentCost = gpTierPricing?.price || 0
          }

          // Parent agent margin = sub-agent cost (ownerCostPrice) - parent agent's own cost
          adminCommission = Math.max(0, ownerCostPrice - (parentAgentCost || 0))

          // Grandparent cost from their tier pricing
          const gpTier = grandparentProfile?.pricing_tier || 'customer'
          const { data: gpCostPricing } = await supabase
            .from('data_plan_tier_pricing')
            .select('price')
            .eq('plan_id', plan.id)
            .eq('pricing_tier', gpTier)
            .maybeSingle()
          const grandparentCost = gpCostPricing?.price || 0
          const grandparentMargin = Math.max(0, (parentAgentCost || 0) - grandparentCost)

          // Store for later crediting (lines ~1091)
          ;(storefrontOrder as any)._grandparentId = gpAdminId
          ;(storefrontOrder as any)._grandparentCommission = grandparentMargin

          console.log(`Sub-agent hierarchy: ownerCost=${ownerCostPrice}, parentCost=${parentAgentCost}, gpCost=${grandparentCost}`)
          console.log(`Margins: adminComm(parent)=${adminCommission}, grandparent=${grandparentMargin}`)
        }
        } else {
          // Regular agent: resolve agent's cost from agent_pricing
          const agentTier = agent.pricing_tier || 'subscriber'
          const parentTierForAdmin = parentProfile?.pricing_tier || 'customer'
          
          // Get agent's cost (what admin charges the agent)
          const { data: agentPricingRow } = await supabase
            .from('agent_pricing')
            .select('agent_price')
            .eq('plan_id', plan.id)
            .eq('admin_id', agent.parent_id)
            .eq('pricing_tier', agentTier)
            .maybeSingle()
          
          let agentCost = agentPricingRow?.agent_price
          if (!agentCost) {
            // Fallback: legacy pricing (any tier from same admin)
            const { data: legacyPricing } = await supabase
              .from('agent_pricing')
              .select('agent_price')
              .eq('admin_id', agent.parent_id)
              .eq('plan_id', plan.id)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle()
            agentCost = legacyPricing?.agent_price
          }
          if (!agentCost) {
            // Fallback: agent's own tier pricing
            const { data: agentTierPricing } = await supabase
              .from('data_plan_tier_pricing')
              .select('price')
              .eq('plan_id', plan.id)
              .eq('pricing_tier', agentTier)
              .maybeSingle()
            agentCost = agentTierPricing?.price || plan.base_price
          }

          // Set ownerCostPrice to agent's actual cost
          ownerCostPrice = agentCost

          // Admin margin = agent cost - admin's own tier cost
          if (isMtnNetwork) {
            const { data: effectiveAdminCost } = await supabase.rpc('get_effective_mtn_price', {
              p_plan_id: plan.id,
              p_pricing_tier: parentTierForAdmin,
            })
            const adminCostToSuperAdmin = effectiveAdminCost ?? 0
            adminCommission = Math.max(0, ownerCostPrice - adminCostToSuperAdmin)
          } else {
            const { data: adminCostPricing } = await supabase
              .from('data_plan_tier_pricing')
              .select('price')
              .eq('plan_id', plan.id)
              .eq('pricing_tier', parentTierForAdmin)
              .maybeSingle()
            
            const adminCostToSuperAdmin = adminCostPricing?.price || 0
            adminCommission = Math.max(0, ownerCostPrice - adminCostToSuperAdmin)
          }

          console.log(`Regular agent: agentCost=${ownerCostPrice}, adminCommission=${adminCommission}`)
        }
      }
    }



  const commission = price - ownerCostPrice
  console.log(`Data Commission - Price: ${price}, Owner Cost: ${ownerCostPrice}, Commission: ${commission}`)

  // Create transaction for fulfillment
  const txRef = storefrontOrder.payment_reference
  const { data: existingTx } = await supabase
    .from('transactions')
    .select('id, status')
    .eq('reference', txRef)
    .eq('source', 'storefront')
    .maybeSingle()

  if (!existingTx && planId) {
    await supabase.from('transactions').insert({
      user_id: agentId,
      amount: ownerCostPrice,
      type: 'purchase',
      status: 'pending',
      reference: txRef,
      phone_number: beneficiaryPhone,
      plan_id: planId,
      commission_earned_by_parent: adminCommission > 0 ? adminCommission : null,
      source: 'storefront',
      related_order_id: storefrontOrder.id,
      description: `Storefront order: ${bundleSizeGB}GB ${networkName} for ${beneficiaryPhone}`,
    })
  }

  // Credit agent commission
  // CRITICAL: Check commission_credited flag FIRST - this is the source of truth
  let commissionCredited = storefrontOrder.commission_credited || false
  let commissionError: string | null = null

  if (commission > 0 && !commissionCredited) {
    // CRITICAL: Use order.id (UUID) as reference, NOT payment_reference
    const commissionRef = `SF_COMM_${storefrontOrder.id}`
    
    // ENHANCED idempotency check - match BOTH new format AND legacy formats
    const { data: existingComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', agentId)
      .eq('type', 'credit')
      .eq('source', 'storefront')
      .or(`reference.eq.${commissionRef},reference.ilike.SF_COMM_%${storefrontOrder.id}%,reference.ilike.SF_COMM_order_STOREFRONT_%`)
      .maybeSingle()

    if (existingComm) {
      console.log(`Commission already credited for this order: ${existingComm.id}`)
      commissionCredited = true
    } else {
      // The RPC also has internal idempotency check as extra safety
      const { data: creditResult, error: creditError } = await supabase.rpc('credit_wallet_commission', {
        p_user_id: agentId,
        p_amount: commission,
        p_reference: commissionRef,
      })

      if (creditError) {
        if (creditError.message?.includes('duplicate') || creditError.message?.includes('already')) {
          console.log('Commission already credited (RPC idempotency)')
          commissionCredited = true
        } else {
          console.error('Failed to credit commission:', creditError)
          commissionError = creditError.message
          await notifySuperAdminsOfFailure(supabase, smsApiKey, smsSenderId, storefrontOrder.id, agentId, commission, commissionError || 'Unknown')
        }
      } else if (creditResult?.already_processed) {
        console.log('Commission already credited (RPC returned already_processed)')
        commissionCredited = true
      } else {
        console.log(`Agent ${agentId} credited with commission: ${commission}`)
        commissionCredited = true
      }
    }
  } else {
    commissionCredited = true
  }

  // Credit ADMIN commission (parent's margin on agent sales)
  // CRITICAL: Use order.id (UUID) as reference, NOT payment_reference (which can vary)
  if (!isAdminStorefront && adminCommission > 0 && agent.parent_id) {
    const adminCommRef = `SF_ADMIN_COMM_${storefrontOrder.id}`
    
    // Idempotency check for admin commission - check BOTH old and new formats
    const { data: existingAdminComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', agent.parent_id)
      .eq('type', 'credit')
      .or(`reference.eq.${adminCommRef},reference.ilike.SF_ADMIN_COMM_%${storefrontOrder.id}%,reference.ilike.SF_ADMIN_COMM_%${storefrontOrder.payment_reference}%`)
      .maybeSingle()

    if (existingAdminComm) {
      console.log(`Admin commission already credited: ${existingAdminComm.id}`)
    } else {
      const { data: adminCreditResult, error: adminCreditError } = await supabase.rpc('credit_wallet_commission', {
        p_user_id: agent.parent_id,
        p_amount: adminCommission,
        p_reference: adminCommRef,
      })

      if (adminCreditError) {
        if (adminCreditError.message?.includes('duplicate') || adminCreditError.message?.includes('already')) {
          console.log('Admin commission already credited (RPC idempotency)')
        } else {
          console.error('Failed to credit admin commission:', adminCreditError)
          // Don't block order - admin commission failure is logged but not fatal
        }
      } else if (adminCreditResult?.already_processed) {
        console.log('Admin commission already credited (RPC returned already_processed)')
      } else {
        console.log(`Admin ${agent.parent_id} credited with commission: ${adminCommission}`)
        
        // Send SMS to admin about commission
        if (smsApiKey) {
          const { data: adminProfile } = await supabase
            .from('profiles')
            .select('phone_number, full_name')
            .eq('id', agent.parent_id)
            .maybeSingle()
          
          if (adminProfile?.phone_number) {
            const adminMsg = `Commission Alert: You earned GHS ${adminCommission.toFixed(2)} from ${agent.full_name || 'agent'}'s ${bundleSizeGB}GB ${networkName} sale.`
            await sendSms(adminProfile.phone_number, adminMsg, smsApiKey, smsSenderId)
          }
        }
      }
    }
  }

  // CASCADING: Credit grandparent admin commission for sub-agent storefronts
  const grandparentId = (storefrontOrder as any)._grandparentId
  const grandparentCommission = (storefrontOrder as any)._grandparentCommission
  if (grandparentId && grandparentCommission > 0) {
    const gpCommRef = `SF_GP_COMM_${storefrontOrder.id}`
    
    const { data: existingGpComm } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', grandparentId)
      .eq('type', 'credit')
      .eq('source', 'storefront')
      .or(`reference.eq.${gpCommRef},reference.ilike.SF_GP_COMM_%${storefrontOrder.id}%`)
      .maybeSingle()

    if (existingGpComm) {
      console.log(`Grandparent commission already credited: ${existingGpComm.id}`)
    } else {
      const { data: gpCreditResult, error: gpCreditError } = await supabase.rpc('credit_wallet_commission', {
        p_user_id: grandparentId,
        p_amount: grandparentCommission,
        p_reference: gpCommRef,
      })

      if (gpCreditError) {
        if (!gpCreditError.message?.includes('duplicate') && !gpCreditError.message?.includes('already')) {
          console.error('Failed to credit grandparent commission:', gpCreditError)
        }
      } else if (!gpCreditResult?.already_processed) {
        console.log(`Grandparent admin ${grandparentId} credited with commission: ${grandparentCommission}`)
        
        if (smsApiKey) {
          const { data: gpProfile } = await supabase
            .from('profiles')
            .select('phone_number, full_name')
            .eq('id', grandparentId)
            .maybeSingle()
          
          if (gpProfile?.phone_number) {
            const gpMsg = `Sub-Agent Commission: GHS ${grandparentCommission.toFixed(2)} from sub-agent's ${bundleSizeGB}GB ${networkName} storefront sale.`
            await sendSms(gpProfile.phone_number, gpMsg, smsApiKey, smsSenderId)
          }
        }
      }
    }
  }

  // Update storefront_orders table (tracks payment/commission status)
  // NOTE: Transaction status stays 'pending' so external-api-cron picks it up for fulfillment
  await supabase
    .from('storefront_orders')
    .update({ 
      status: commissionCredited ? 'paid' : 'processing', // 'paid' indicates commission credited, awaiting delivery
      commission_credited: commissionCredited,
      commission_error: commissionError 
    })
    .eq('id', storefrontOrder.id)

  // Send SMS
  if (smsApiKey && !storefrontOrder.commission_credited) {
    const beneficiaryMsg = `Your ${bundleSizeGB}GB ${networkName} data bundle order has been received! Delivery shortly. Thank you!`
    await sendSms(beneficiaryPhone, beneficiaryMsg, smsApiKey, smsSenderId)

    if (agent.phone_number && commission > 0 && agent.phone_number !== beneficiaryPhone) {
      const agentMsg = `Hi ${agent.full_name || 'Agent'}, you earned GHS ${commission.toFixed(2)} from ${bundleSizeGB}GB ${networkName} sale to ${beneficiaryPhone}.`
      await sendSms(agent.phone_number, agentMsg, smsApiKey, smsSenderId)
    }
  }

  await logWebhook({
    status: 'processed',
    responseStatus: 200,
    payload: data,
    externalRef: storefrontOrder.payment_reference,
    transactionId,
    responseBody: { message: 'Data bundle order processed successfully.' },
  })
}

import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-secret',
}

/**
 * Parses MTN MoMo SMS to extract payment details
 * 
 * Format 1 (Payment received):
 * "Payment received for GHS 100.00 from JEMIMA BOANU  Current Balance: GHS 19092.48 . 
 *  Available Balance: GHS 19092.48. Reference: REXA123ABC. Transaction ID: 73076824761. TRANSACTION FEE: 0.00"
 * 
 * Format 2 (Cash In received):
 * "Cash In received for GHS 500.00 from AMENYO JOSHUA . Current Balance GHS 18992.48 
 *  Available Balance GHS 18992.48. Transaction ID: 73070709855. Fee charged: GHS 0..."
 */
function parseMtnSms(message: string): { 
  amount: number | null; 
  senderName: string | null; 
  transactionId: string | null; 
  reference: string | null;
} {
  const result = {
    amount: null as number | null,
    senderName: null as string | null,
    transactionId: null as string | null,
    reference: null as string | null,
  }

  // Extract amount - matches "for GHS XXX.XX"
  const amountMatch = message.match(/for\s+GHS\s+([\d,]+\.?\d*)/i)
  if (amountMatch) {
    result.amount = parseFloat(amountMatch[1].replace(/,/g, ''))
  }

  // Extract sender name - matches "from NAME" up to "Current" or "."
  const senderMatch = message.match(/from\s+([A-Z\s]+?)(?:\s*\.?\s*Current|\s*\.)/i)
  if (senderMatch) {
    result.senderName = senderMatch[1].trim()
  }

  // Extract transaction ID
  const txIdMatch = message.match(/Transaction\s+ID[:\s]+(\d+)/i)
  if (txIdMatch) {
    result.transactionId = txIdMatch[1]
  }

  // Extract reference (our numeric code) - matches "Reference: XXXXXXXXXX" (10 digits)
  const refMatch = message.match(/Reference[:\s]+(\d{10})/i)
  if (refMatch) {
    result.reference = refMatch[1]
  }

  return result
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const WEBHOOK_SECRET = Deno.env.get('FORWARD_SMS_WEBHOOK_SECRET')

    const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!)

    // Parse body first - secret is expected in the body only
    const body = await req.json()
    const bodySecret = body.secret || body.webhook_secret
    
    if (bodySecret !== WEBHOOK_SECRET) {
      console.error('Invalid webhook secret')
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    console.log('Forward SMS webhook received:', JSON.stringify(body))

    // Extract SMS content from Forward SMS app payload
    const smsMessage = body.message || body.text || body.body || body.sms
    const smsFrom = body.from || body.sender || body.phone

    if (!smsMessage) {
      console.error('No SMS message in payload')
      return new Response(
        JSON.stringify({ error: 'No SMS message found' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Check if this is an MTN MoMo payment SMS
    const isMomoPayment = smsMessage.toLowerCase().includes('payment received') || 
                          smsMessage.toLowerCase().includes('cash in received')

    if (!isMomoPayment) {
      console.log('Not a MoMo payment SMS, ignoring')
      return new Response(
        JSON.stringify({ message: 'Not a MoMo payment SMS' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Parse the SMS
    const parsed = parseMtnSms(smsMessage)
    console.log('Parsed SMS:', JSON.stringify(parsed))

    if (!parsed.amount || parsed.amount <= 0) {
      console.error('Invalid amount in SMS')
      return new Response(
        JSON.stringify({ error: 'Invalid amount' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!parsed.transactionId) {
      console.error('No transaction ID in SMS')
      return new Response(
        JSON.stringify({ error: 'No transaction ID' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Check for duplicate processing using transaction ID
    const { data: existingTopup } = await supabase
      .from('pending_manual_topups')
      .select('id, status')
      .eq('momo_transaction_id', parsed.transactionId)
      .maybeSingle()

    if (existingTopup) {
      console.log('Transaction already processed:', parsed.transactionId)
      return new Response(
        JSON.stringify({ message: 'Already processed', status: existingTopup.status }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Determine matching strategy: reference code first, then transaction ID fallback
    let pendingTopup = null
    let matchedBy: 'reference' | 'transaction_id' | null = null

    // First try: match by reference code if present
    if (parsed.reference) {
      const { data, error } = await supabase
        .from('pending_manual_topups')
        .select('*')
        .eq('reference_code', parsed.reference)
        .eq('status', 'pending')
        .gt('expires_at', new Date().toISOString())
        .maybeSingle()

      if (error) {
        console.error('Error finding by reference:', error)
        throw error
      }

      if (data) {
        pendingTopup = data
        matchedBy = 'reference'
        console.log('Matched by reference:', parsed.reference)
      }
    }

    // Fallback: match by transaction ID if no reference or no match found
    if (!pendingTopup && parsed.transactionId) {
      // Check if user manually submitted this transaction ID for matching
      const { data, error } = await supabase
        .from('pending_manual_topups')
        .select('*')
        .eq('submitted_transaction_id', parsed.transactionId)
        .eq('status', 'pending')
        .gt('expires_at', new Date().toISOString())
        .maybeSingle()

      if (error) {
        console.error('Error finding by transaction ID:', error)
        throw error
      }

      if (data) {
        pendingTopup = data
        matchedBy = 'transaction_id'
        console.log('Matched by submitted transaction ID:', parsed.transactionId)
      }
    }

    if (!pendingTopup) {
      // Store unmatched payment for later manual matching
      console.log('No pending topup found, storing for manual matching')
      
      await supabase.from('unmatched_momo_payments').insert({
        transaction_id: parsed.transactionId,
        amount: parsed.amount,
        sender_name: parsed.senderName,
        reference: parsed.reference,
        raw_message: smsMessage,
        status: 'pending'
      })

      return new Response(
        JSON.stringify({ 
          message: 'Payment received but no matching topup found',
          transaction_id: parsed.transactionId,
          stored: true
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Verify amount matches (with small tolerance for fees)
    const amountDiff = Math.abs(pendingTopup.amount - parsed.amount)
    if (amountDiff > 1) {
      console.error(`Amount mismatch: expected ${pendingTopup.amount}, got ${parsed.amount}`)
      return new Response(
        JSON.stringify({ error: 'Amount mismatch', expected: pendingTopup.amount, received: parsed.amount }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Process the topup using the RPC function
    const { data: processResult, error: processError } = await supabase.rpc('process_manual_topup', {
      p_reference_code: pendingTopup.reference_code,
      p_transaction_id: parsed.transactionId,
      p_sender_name: parsed.senderName || 'Unknown'
    })

    if (processError) {
      console.error('Error processing topup:', processError)
      throw processError
    }

    console.log('Process result:', JSON.stringify(processResult))

    if (!processResult?.success) {
      return new Response(
        JSON.stringify({ error: processResult?.error || 'Processing failed' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Create notification for the user
    await supabase.from('notifications').insert({
      user_id: processResult.user_id,
      type: 'wallet_credit',
      title: 'Manual Top-up Successful',
      message: `GHS ${parsed.amount.toFixed(2)} has been added to your wallet via MoMo from ${parsed.senderName || 'MTN Mobile Money'}.`,
      data: {
        amount: parsed.amount,
        transaction_id: parsed.transactionId,
        reference: pendingTopup.reference_code,
        sender_name: parsed.senderName,
        matched_by: matchedBy
      }
    })

    // Send SMS notification to user about successful topup
    try {
      const { data: userProfile } = await supabase
        .from('profiles')
        .select('phone_number, full_name')
        .eq('id', processResult.user_id)
        .single()

      if (userProfile?.phone_number) {
        const smsMessage = `Hi ${userProfile.full_name || 'Customer'}, GHS ${parsed.amount.toFixed(2)} has been credited to your Rexamart wallet. New balance: GHS ${(processResult.new_balance ?? 0).toFixed(2)}`

        const MOOLRE_SMS_API_KEY = Deno.env.get("MOOLRE_SMS_API_KEY")
        const MOOLRE_SMS_SENDER_ID = Deno.env.get("MOOLRE_SMS_SENDER_ID") || "Rexamart GH"

        if (MOOLRE_SMS_API_KEY) {
          await fetch("https://api.moolre.com/open/sms/send", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-API-VASKEY": MOOLRE_SMS_API_KEY,
            },
            body: JSON.stringify({
              type: 1,
              senderid: MOOLRE_SMS_SENDER_ID,
              messages: [{
                recipient: userProfile.phone_number.replace(/[^\d+]/g, ""),
                message: smsMessage,
                ref: `topup-sms-${crypto.randomUUID()}`,
              }],
            }),
          })
          console.log(`Topup SMS sent to ${userProfile.phone_number}`)
        }
      }
    } catch (smsError) {
      console.error('Failed to send topup SMS (non-critical):', smsError)
    }

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: 'Wallet credited successfully',
        amount: parsed.amount,
        new_balance: processResult.new_balance,
        matched_by: matchedBy
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    console.error('Webhook error:', errorMessage)
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})

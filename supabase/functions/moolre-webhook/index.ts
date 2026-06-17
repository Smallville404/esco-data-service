import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Send SMS notification via Moolre
async function sendSmsNotification(phone: string, message: string): Promise<boolean> {
  const MOOLRE_API_KEY = Deno.env.get('MOOLRE_API_KEY')
  const MOOLRE_SECRET_KEY = Deno.env.get('MOOLRE_SECRET_KEY')
  
  if (!MOOLRE_API_KEY || !MOOLRE_SECRET_KEY) {
    console.error('SMS credentials not configured')
    return false
  }

  try {
    // Format phone number
    let formattedPhone = phone.replace(/\s+/g, '')
    if (formattedPhone.startsWith('0')) {
      formattedPhone = '233' + formattedPhone.substring(1)
    } else if (!formattedPhone.startsWith('233')) {
      formattedPhone = '233' + formattedPhone
    }

    const response = await fetch('https://api.mfrightmoore.com/messaging/single/sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apiKey: MOOLRE_API_KEY,
        secretKey: MOOLRE_SECRET_KEY,
        message: message,
        recipient: formattedPhone,
        sender: 'REXAMART'
      })
    })

    const result = await response.json()
    console.log('SMS sent:', result)
    return response.ok
  } catch (error) {
    console.error('SMS send error:', error)
    return false
  }
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const MOOLRE_WEBHOOK_SECRET = Deno.env.get('MOOLRE_WEBHOOK_SECRET')

    const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!)

    const data = await req.json()
    console.log('Webhook received:', JSON.stringify(data))

    // Validate the incoming data
    if (!data.data || data.status === undefined) {
      console.error('Invalid webhook payload')
      return new Response(
        JSON.stringify({ message: 'Invalid payload.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // CRITICAL: Verify webhook secret from Moolre
    const webhookSecret = data.data?.secret
    if (!webhookSecret || webhookSecret !== MOOLRE_WEBHOOK_SECRET) {
      console.error('Invalid webhook secret - potential fraud attempt')
      return new Response(
        JSON.stringify({ message: 'Unauthorized.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    console.log('Webhook secret verified successfully')

    // Extract transaction details
    const transactionId = data.data?.transactionid
    const amount = parseFloat(data.data?.value || '0')
    const externalRef = data.data?.externalref

    console.log(`Processing webhook - transactionId: ${transactionId}, amount: ${amount}, externalRef: ${externalRef}`)

    // Check if this is a commission payout (COMM_PAYOUT_ prefix)
    const isCommissionPayout = externalRef?.startsWith('COMM_PAYOUT_')

    if (isCommissionPayout) {
      console.log('Processing commission payout callback')

      // Find the escrow record
      const { data: escrow, error: escrowError } = await supabase
        .from('withdrawal_escrow')
        .select('*, profiles:user_id(full_name, phone_number)')
        .eq('external_ref', externalRef)
        .single()

      if (escrowError || !escrow) {
        console.error('Escrow not found:', externalRef, escrowError)
        return new Response(
          JSON.stringify({ message: 'Escrow not found.' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      // Check if already processed
      if (escrow.status === 'completed' || escrow.status === 'failed') {
        console.log('Payout already processed:', escrow.status)
        return new Response(
          JSON.stringify({ message: 'Already processed.' }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const isSuccess = data.status === 1 || data.status === '1' || data.data?.code === 'OBGH01'

      // Complete the withdrawal using RPC
      const { data: completeResult, error: completeError } = await supabase.rpc('complete_withdrawal', {
        p_escrow_id: escrow.id,
        p_success: isSuccess,
        p_moolre_transaction_id: transactionId || null,
        p_moolre_response: data
      })

      if (completeError) {
        console.error('Failed to complete withdrawal:', completeError)
        return new Response(
          JSON.stringify({ message: 'Failed to complete withdrawal.' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      console.log('Withdrawal completed:', completeResult)

      // Send SMS notification to user
      const userPhone = escrow.profiles?.phone_number || escrow.recipient_phone
      const userName = escrow.profiles?.full_name || 'Valued Customer'
      const payoutAmount = Math.abs(escrow.amount).toFixed(2)

      if (userPhone) {
        if (isSuccess) {
          const message = `Hi ${userName.split(' ')[0]}, your commission withdrawal of GHS ${payoutAmount} has been successfully sent to ${escrow.recipient_phone}. Thank you for using RexaMart!`
          await sendSmsNotification(userPhone, message)
          console.log('Success SMS sent to:', userPhone)
        } else {
          const message = `Hi ${userName.split(' ')[0]}, your commission withdrawal of GHS ${payoutAmount} could not be processed. The funds have been refunded to your account. Please try again or contact support.`
          await sendSmsNotification(userPhone, message)
          console.log('Failure SMS sent to:', userPhone)
        }
      }

      return new Response(
        JSON.stringify({ message: isSuccess ? 'Payout completed successfully.' : 'Payout failed, refunded.' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Handle regular wallet top-ups (original logic)
    if (data.status === 1 || data.status === '1') {
      // Parse user ID from external reference (format: userId_timestamp)
      const parts = externalRef?.split('_')
      if (!parts || !parts[0]) {
        console.error('User ID not found in reference:', externalRef)
        return new Response(
          JSON.stringify({ message: 'User ID not found in the reference.' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const userId = parts[0]
      console.log(`Crediting user: ${userId}, amount: ${amount}`)

      // Use atomic credit_wallet RPC with idempotency key to prevent race conditions
      const { data: creditResult, error: creditError } = await supabase.rpc('credit_wallet', {
        p_user_id: userId,
        p_amount: amount,
        p_reference: `MOOLRE_${transactionId}`,
        p_idempotency_key: externalRef
      })

      // Parse result - could be string or object
      const parsedResult = typeof creditResult === 'string' ? JSON.parse(creditResult) : creditResult

      if (creditError) {
        console.error('Failed to credit wallet:', creditError)
        return new Response(
          JSON.stringify({ message: 'Failed to credit wallet.' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      if (parsedResult?.already_processed) {
        console.log('Transaction already processed (idempotency check):', externalRef)
        return new Response(
          JSON.stringify({ message: 'Transaction already processed.' }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      if (!parsedResult?.success) {
        console.error('Credit wallet failed:', parsedResult?.error)
        return new Response(
          JSON.stringify({ message: parsedResult?.error || 'Failed to credit wallet.' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      console.log(`Wallet credited successfully. New balance: ${parsedResult?.new_balance}`)

      return new Response(
        JSON.stringify({ message: 'Transaction processed successfully.' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    } else {
      // Transaction failed
      console.log('Transaction failed, status:', data.status)

      if (externalRef) {
        await supabase
          .from('transactions')
          .update({ status: 'failed' })
          .eq('reference', externalRef)
      }

      return new Response(
        JSON.stringify({ message: 'Transaction marked as failed.' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    console.error('Webhook error:', errorMessage)
    return new Response(
      JSON.stringify({ message: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})

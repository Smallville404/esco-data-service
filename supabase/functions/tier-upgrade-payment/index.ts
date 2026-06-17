import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.38.4"
import { verifyAuthenticatedUser, authFailureResponse } from "../_shared/jwt-auth.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
}

const MOOLRE_API_URL = 'https://api.moolre.com/open/transact/'
const UPGRADE_AMOUNT_GHS = 100
const TARGET_TIER = 'super_agent'

const CHANNEL_MAP: Record<string, string> = {
  '024': '13', '054': '13', '055': '13', '053': '13', '025': '13', '059': '13',
  '020': '6', '050': '6',
  '027': '7', '026': '7', '056': '7', '057': '7',
}

function normalizePhone(phone: string): string {
  let normalized = phone.replace(/[\s\-+]/g, '')
  if (normalized.startsWith('233')) {
    normalized = '0' + normalized.substring(3)
  }
  if (!normalized.startsWith('0') && normalized.length === 9) {
    normalized = '0' + normalized
  }
  return normalized
}

function getChannelFromPhone(phone: string): string {
  const normalized = normalizePhone(phone)
  const prefix = normalized.substring(0, 3)
  return CHANNEL_MAP[prefix] ?? '13'
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const MOOLRE_API_USER = Deno.env.get('MOOLRE_API_USER')
    const MOOLRE_PUB_KEY = Deno.env.get('MOOLRE_PUB_KEY')
    const MOOLRE_API_KEY = Deno.env.get('MOOLRE_API_KEY')
    const MOOLRE_ACCOUNT_NUMBER = Deno.env.get('MOOLRE_ACCOUNT_NUMBER')

    if (!MOOLRE_API_USER || !MOOLRE_PUB_KEY || !MOOLRE_API_KEY || !MOOLRE_ACCOUNT_NUMBER) {
      throw new Error('Moolre API not configured')
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey)
    const { action, reference, userId, phone } = await req.json()

    // ===================== INITIALIZE =====================
    if (action === 'initialize') {
      const authResult = await verifyAuthenticatedUser(req, supabaseUrl, supabaseAnonKey, userId)
      if (!authResult.ok) {
        return authFailureResponse(authResult, corsHeaders)
      }

      if (!phone) {
        return new Response(JSON.stringify({ success: false, error: 'Phone number is required' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      const normalizedPhone = normalizePhone(phone)
      if (normalizedPhone.length !== 10) {
        return new Response(JSON.stringify({ success: false, error: 'Invalid phone number' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      // Validate user
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('id, email, full_name, pricing_tier, role')
        .eq('id', userId)
        .maybeSingle()

      if (profileError || !profile) {
        return new Response(JSON.stringify({ success: false, error: 'User not found' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      const { data: roleData } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .maybeSingle()

      const userRole = roleData?.role || profile.role
      if (userRole !== 'admin') {
        return new Response(JSON.stringify({ success: false, error: 'Only admins can upgrade tiers' }), {
          status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      if (profile.pricing_tier === TARGET_TIER) {
        return new Response(JSON.stringify({ success: false, error: 'Already on Super Agent tier' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      const ref = `tier_upgrade_${userId.slice(0, 8)}_${Date.now().toString(36)}`
      const channel = getChannelFromPhone(normalizedPhone)

      // Initiate Moolre collection
      const moolrePayload = {
        type: 1,
        channel: parseInt(channel),
        currency: 'GHS',
        payer: normalizedPhone,
        amount: UPGRADE_AMOUNT_GHS,
        externalref: ref,
        reference: 'Super Agent Upgrade',
        accountnumber: MOOLRE_ACCOUNT_NUMBER,
      }

      console.log('Moolre tier upgrade collect request:', JSON.stringify(moolrePayload))

      const moolreRes = await fetch(`${MOOLRE_API_URL}payment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-USER': MOOLRE_API_USER,
          'X-API-PUBKEY': MOOLRE_PUB_KEY,
        },
        body: JSON.stringify(moolrePayload),
      })

      const resText = await moolreRes.text()
      console.log('Moolre tier upgrade response:', resText)

      let moolreData
      try {
        moolreData = JSON.parse(resText)
      } catch {
        throw new Error('Invalid response from payment gateway')
      }

      if (moolreData.status !== 1 && moolreData.code !== 'TR099') {
        return new Response(JSON.stringify({ success: false, error: moolreData.message || 'Payment initiation failed' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      // Store pending upgrade
      await supabase.from('tier_upgrade_payments').insert({
        user_id: userId,
        reference: ref,
        amount: UPGRADE_AMOUNT_GHS,
        from_tier: profile.pricing_tier || 'customer',
        to_tier: TARGET_TIER,
        status: 'pending',
      })

      return new Response(JSON.stringify({
        success: true,
        message: 'Payment prompt sent! Please approve on your phone.',
        reference: ref,
        transactionId: moolreData.data?.transactionid,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // ===================== VERIFY (poll status) =====================
    if (action === 'verify') {
      if (!reference) {
        return new Response(JSON.stringify({ success: false, error: 'Reference required' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      // Check if already completed
      const { data: upgradeRecord } = await supabase
        .from('tier_upgrade_payments')
        .select('*')
        .eq('reference', reference)
        .maybeSingle()

      if (!upgradeRecord) {
        return new Response(JSON.stringify({ success: false, error: 'Upgrade record not found' }), {
          status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      const authResult = await verifyAuthenticatedUser(
        req,
        supabaseUrl,
        supabaseAnonKey,
        upgradeRecord.user_id,
      )
      if (!authResult.ok) {
        return authFailureResponse(authResult, corsHeaders)
      }

      if (upgradeRecord.status === 'completed') {
        return new Response(JSON.stringify({ success: true, message: 'Already upgraded' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      // Check Moolre status
      const statusPayload = {
        type: 1,
        idtype: 1, // by externalref
        id: reference,
        accountnumber: MOOLRE_ACCOUNT_NUMBER,
      }

      const statusRes = await fetch(`${MOOLRE_API_URL}status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-USER': MOOLRE_API_USER,
          'X-API-KEY': MOOLRE_API_KEY,
        },
        body: JSON.stringify(statusPayload),
      })

      const statusText = await statusRes.text()
      console.log('Moolre tier upgrade status response:', statusText)

      let statusData
      try {
        statusData = JSON.parse(statusText)
      } catch {
        return new Response(JSON.stringify({ success: false, error: 'Could not check payment status', pending: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      const txStatus = statusData.data?.txstatus
      console.log(`Tier upgrade status check - txstatus: ${txStatus}`)

      // txstatus: 1=Successful, 0=Pending, 2=Failed
      if (txStatus === 0) {
        return new Response(JSON.stringify({ success: false, pending: true, message: 'Payment still pending' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      if (txStatus === 2) {
        await supabase.from('tier_upgrade_payments')
          .update({ status: 'failed' })
          .eq('reference', reference)

        return new Response(JSON.stringify({ success: false, error: 'Payment failed' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      if (txStatus === 1) {
        const paidAmount = Number(statusData.data?.amount ?? statusData.data?.value ?? 0)
        if (paidAmount > 0 && Math.abs(paidAmount - UPGRADE_AMOUNT_GHS) > 0.05) {
          console.error(`Tier upgrade amount mismatch: expected ${UPGRADE_AMOUNT_GHS}, got ${paidAmount}`)
          return new Response(JSON.stringify({ success: false, error: 'Payment amount mismatch' }), {
            status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          })
        }

        const { data: claimed, error: claimError } = await supabase
          .from('tier_upgrade_payments')
          .update({ status: 'completed', completed_at: new Date().toISOString() })
          .eq('reference', reference)
          .eq('status', 'pending')
          .select('*')
          .maybeSingle()

        if (claimError) throw claimError
        if (!claimed) {
          return new Response(JSON.stringify({ success: true, message: 'Already upgraded' }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          })
        }

        const { error: updateError } = await supabase
          .from('profiles')
          .update({ pricing_tier: TARGET_TIER })
          .eq('id', upgradeRecord.user_id)

        if (updateError) throw updateError

        await supabase.from('audit_logs').insert({
          user_id: upgradeRecord.user_id,
          action: 'tier_upgrade',
          entity_type: 'profile',
          entity_id: upgradeRecord.user_id,
          old_data: { pricing_tier: upgradeRecord.from_tier },
          new_data: { pricing_tier: TARGET_TIER, payment_reference: reference },
        })

        return new Response(JSON.stringify({ success: true, message: 'Tier upgraded successfully' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      // Unknown status
      return new Response(JSON.stringify({ success: false, pending: true, message: 'Payment status unknown, retrying...' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    return new Response(JSON.stringify({ success: false, error: 'Invalid action' }), {
      status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })

  } catch (error) {
    console.error('Tier upgrade error:', error)
    return new Response(JSON.stringify({ success: false, error: error.message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})

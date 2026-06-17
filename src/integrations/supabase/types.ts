export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      action_rate_limits: {
        Row: {
          action: string
          count: number
          user_id: string
          window_ends_at: string
        }
        Insert: {
          action: string
          count?: number
          user_id: string
          window_ends_at: string
        }
        Update: {
          action?: string
          count?: number
          user_id?: string
          window_ends_at?: string
        }
        Relationships: []
      }
      admin_announcements: {
        Row: {
          announcement_type: string | null
          created_at: string | null
          ends_at: string | null
          id: string
          message: string
          sender_id: string
          starts_at: string | null
          target_role: string | null
          target_user_ids: string[] | null
          title: string
        }
        Insert: {
          announcement_type?: string | null
          created_at?: string | null
          ends_at?: string | null
          id?: string
          message: string
          sender_id: string
          starts_at?: string | null
          target_role?: string | null
          target_user_ids?: string[] | null
          title: string
        }
        Update: {
          announcement_type?: string | null
          created_at?: string | null
          ends_at?: string | null
          id?: string
          message?: string
          sender_id?: string
          starts_at?: string | null
          target_role?: string | null
          target_user_ids?: string[] | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_announcements_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_announcements_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_announcements_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_api_keys: {
        Row: {
          admin_id: string
          allowed_ips: string[] | null
          api_key_hash: string
          api_key_prefix: string
          blacklisted_at: string | null
          blacklisted_by: string | null
          blacklisted_reason: string | null
          created_at: string
          created_by_admin_id: string | null
          created_for_agent_id: string | null
          daily_quota: number | null
          expires_at: string | null
          geo_restrictions: string[] | null
          id: string
          is_active: boolean | null
          is_blacklisted: boolean | null
          is_suspended: boolean | null
          key_type: string
          last_error: string | null
          last_error_at: string | null
          last_used_at: string | null
          monthly_quota: number | null
          name: string
          rate_limit_per_minute: number | null
          request_count: number | null
          suspended_at: string | null
          suspended_by: string | null
          suspended_reason: string | null
          test_mode: boolean | null
          time_restrictions: Json | null
          updated_at: string
          webhook_url: string | null
        }
        Insert: {
          admin_id: string
          allowed_ips?: string[] | null
          api_key_hash: string
          api_key_prefix: string
          blacklisted_at?: string | null
          blacklisted_by?: string | null
          blacklisted_reason?: string | null
          created_at?: string
          created_by_admin_id?: string | null
          created_for_agent_id?: string | null
          daily_quota?: number | null
          expires_at?: string | null
          geo_restrictions?: string[] | null
          id?: string
          is_active?: boolean | null
          is_blacklisted?: boolean | null
          is_suspended?: boolean | null
          key_type?: string
          last_error?: string | null
          last_error_at?: string | null
          last_used_at?: string | null
          monthly_quota?: number | null
          name?: string
          rate_limit_per_minute?: number | null
          request_count?: number | null
          suspended_at?: string | null
          suspended_by?: string | null
          suspended_reason?: string | null
          test_mode?: boolean | null
          time_restrictions?: Json | null
          updated_at?: string
          webhook_url?: string | null
        }
        Update: {
          admin_id?: string
          allowed_ips?: string[] | null
          api_key_hash?: string
          api_key_prefix?: string
          blacklisted_at?: string | null
          blacklisted_by?: string | null
          blacklisted_reason?: string | null
          created_at?: string
          created_by_admin_id?: string | null
          created_for_agent_id?: string | null
          daily_quota?: number | null
          expires_at?: string | null
          geo_restrictions?: string[] | null
          id?: string
          is_active?: boolean | null
          is_blacklisted?: boolean | null
          is_suspended?: boolean | null
          key_type?: string
          last_error?: string | null
          last_error_at?: string | null
          last_used_at?: string | null
          monthly_quota?: number | null
          name?: string
          rate_limit_per_minute?: number | null
          request_count?: number | null
          suspended_at?: string | null
          suspended_by?: string | null
          suspended_reason?: string | null
          test_mode?: boolean | null
          time_restrictions?: Json | null
          updated_at?: string
          webhook_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_api_keys_blacklisted_by_fkey"
            columns: ["blacklisted_by"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_api_keys_blacklisted_by_fkey"
            columns: ["blacklisted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_api_keys_blacklisted_by_fkey"
            columns: ["blacklisted_by"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_api_keys_created_by_admin_id_fkey"
            columns: ["created_by_admin_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_api_keys_created_by_admin_id_fkey"
            columns: ["created_by_admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_api_keys_created_by_admin_id_fkey"
            columns: ["created_by_admin_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_api_keys_created_for_agent_id_fkey"
            columns: ["created_for_agent_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_api_keys_created_for_agent_id_fkey"
            columns: ["created_for_agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_api_keys_created_for_agent_id_fkey"
            columns: ["created_for_agent_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_api_keys_suspended_by_fkey"
            columns: ["suspended_by"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_api_keys_suspended_by_fkey"
            columns: ["suspended_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_api_keys_suspended_by_fkey"
            columns: ["suspended_by"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_promotion_codes: {
        Row: {
          code: string
          created_at: string | null
          created_by: string
          expires_at: string | null
          id: string
          is_active: boolean | null
          max_uses: number | null
          updated_at: string | null
          uses_count: number | null
        }
        Insert: {
          code: string
          created_at?: string | null
          created_by: string
          expires_at?: string | null
          id?: string
          is_active?: boolean | null
          max_uses?: number | null
          updated_at?: string | null
          uses_count?: number | null
        }
        Update: {
          code?: string
          created_at?: string | null
          created_by?: string
          expires_at?: string | null
          id?: string
          is_active?: boolean | null
          max_uses?: number | null
          updated_at?: string | null
          uses_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_promotion_codes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_promotion_codes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_promotion_codes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_referral_codes: {
        Row: {
          admin_id: string
          code: string
          created_at: string | null
          id: string
          is_active: boolean | null
          updated_at: string | null
          uses_count: number | null
        }
        Insert: {
          admin_id: string
          code: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          updated_at?: string | null
          uses_count?: number | null
        }
        Update: {
          admin_id?: string
          code?: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          updated_at?: string | null
          uses_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_referral_codes_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_referral_codes_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_referral_codes_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_result_checker_settings: {
        Row: {
          admin_id: string
          bece_price: number
          created_at: string
          id: string
          is_bece_active: boolean
          is_wassce_active: boolean
          updated_at: string
          wassce_price: number
        }
        Insert: {
          admin_id: string
          bece_price?: number
          created_at?: string
          id?: string
          is_bece_active?: boolean
          is_wassce_active?: boolean
          updated_at?: string
          wassce_price?: number
        }
        Update: {
          admin_id?: string
          bece_price?: number
          created_at?: string
          id?: string
          is_bece_active?: boolean
          is_wassce_active?: boolean
          updated_at?: string
          wassce_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "admin_result_checker_settings_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: true
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_result_checker_settings_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_result_checker_settings_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: true
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_stock_settings: {
        Row: {
          admin_id: string
          id: string
          is_out_of_stock: boolean | null
          network_id: string
        }
        Insert: {
          admin_id: string
          id?: string
          is_out_of_stock?: boolean | null
          network_id: string
        }
        Update: {
          admin_id?: string
          id?: string
          is_out_of_stock?: boolean | null
          network_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_stock_settings_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_stock_settings_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_stock_settings_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_stock_settings_network_id_fkey"
            columns: ["network_id"]
            isOneToOne: false
            referencedRelation: "networks"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_sunday_agent_pricing: {
        Row: {
          admin_id: string
          created_at: string
          id: string
          plan_id: string
          pricing_tier: string
          sunday_price: number
          updated_at: string
        }
        Insert: {
          admin_id: string
          created_at?: string
          id?: string
          plan_id: string
          pricing_tier?: string
          sunday_price: number
          updated_at?: string
        }
        Update: {
          admin_id?: string
          created_at?: string
          id?: string
          plan_id?: string
          pricing_tier?: string
          sunday_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_sunday_agent_pricing_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "data_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      afa_orders: {
        Row: {
          admin_id: string | null
          agent_id: string
          amount: number
          card_id: string
          card_type: string
          commission_earned: number | null
          created_at: string
          customer_name: string
          customer_phone: string
          id: string
          occupation: string
          region: string
          source: string
          status: string
          updated_at: string
        }
        Insert: {
          admin_id?: string | null
          agent_id: string
          amount: number
          card_id: string
          card_type: string
          commission_earned?: number | null
          created_at?: string
          customer_name: string
          customer_phone: string
          id?: string
          occupation: string
          region: string
          source?: string
          status?: string
          updated_at?: string
        }
        Update: {
          admin_id?: string | null
          agent_id?: string
          amount?: number
          card_id?: string
          card_type?: string
          commission_earned?: number | null
          created_at?: string
          customer_name?: string
          customer_phone?: string
          id?: string
          occupation?: string
          region?: string
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      afa_pricing: {
        Row: {
          base_price: number
          created_at: string
          id: string
          is_active: boolean | null
          updated_at: string
        }
        Insert: {
          base_price: number
          created_at?: string
          id?: string
          is_active?: boolean | null
          updated_at?: string
        }
        Update: {
          base_price?: number
          created_at?: string
          id?: string
          is_active?: boolean | null
          updated_at?: string
        }
        Relationships: []
      }
      afa_tier_pricing: {
        Row: {
          created_at: string
          id: string
          is_active: boolean | null
          price: number
          pricing_tier: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean | null
          price?: number
          pricing_tier: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean | null
          price?: number
          pricing_tier?: string
          updated_at?: string
        }
        Relationships: []
      }
      agent_afa_pricing: {
        Row: {
          agent_id: string
          created_at: string | null
          id: string
          is_active: boolean | null
          price: number
          updated_at: string | null
        }
        Insert: {
          agent_id: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          price: number
          updated_at?: string | null
        }
        Update: {
          agent_id?: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          price?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_afa_pricing_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: true
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_afa_pricing_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_afa_pricing_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: true
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_pricing: {
        Row: {
          admin_id: string
          agent_price: number
          created_at: string
          id: string
          plan_id: string
          pricing_tier: string | null
          updated_at: string
        }
        Insert: {
          admin_id: string
          agent_price: number
          created_at?: string
          id?: string
          plan_id: string
          pricing_tier?: string | null
          updated_at?: string
        }
        Update: {
          admin_id?: string
          agent_price?: number
          created_at?: string
          id?: string
          plan_id?: string
          pricing_tier?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_pricing_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_pricing_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_pricing_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_pricing_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "data_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_reports: {
        Row: {
          admin_id: string
          agent_id: string
          created_at: string
          id: string
          message: string
          status: string
          subject: string
          updated_at: string
        }
        Insert: {
          admin_id: string
          agent_id: string
          created_at?: string
          id?: string
          message: string
          status?: string
          subject: string
          updated_at?: string
        }
        Update: {
          admin_id?: string
          agent_id?: string
          created_at?: string
          id?: string
          message?: string
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_reports_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_reports_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_reports_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_reports_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_reports_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_reports_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_store_pricing: {
        Row: {
          agent_id: string
          created_at: string | null
          id: string
          is_active: boolean | null
          plan_id: string
          price: number
          updated_at: string | null
        }
        Insert: {
          agent_id: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          plan_id: string
          price: number
          updated_at?: string | null
        }
        Update: {
          agent_id?: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          plan_id?: string
          price?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_store_pricing_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_store_pricing_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_store_pricing_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_store_pricing_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "data_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_store_stock: {
        Row: {
          agent_id: string
          id: string
          is_out_of_stock: boolean | null
          network_id: string
        }
        Insert: {
          agent_id: string
          id?: string
          is_out_of_stock?: boolean | null
          network_id: string
        }
        Update: {
          agent_id?: string
          id?: string
          is_out_of_stock?: boolean | null
          network_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_store_stock_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_store_stock_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_store_stock_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_store_stock_network_id_fkey"
            columns: ["network_id"]
            isOneToOne: false
            referencedRelation: "networks"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_store_sunday_pricing: {
        Row: {
          agent_id: string
          created_at: string
          id: string
          is_active: boolean | null
          plan_id: string
          sunday_price: number
          updated_at: string
        }
        Insert: {
          agent_id: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          plan_id: string
          sunday_price: number
          updated_at?: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          plan_id?: string
          sunday_price?: number
          updated_at?: string
        }
        Relationships: []
      }
      ai_usage_tracking: {
        Row: {
          created_at: string
          id: string
          message_count: number
          updated_at: string
          usage_date: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          message_count?: number
          updated_at?: string
          usage_date?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message_count?: number
          updated_at?: string
          usage_date?: string
          user_id?: string
        }
        Relationships: []
      }
      api_idempotency_keys: {
        Row: {
          admin_id: string
          created_at: string
          expires_at: string
          id: string
          idempotency_key: string
          request_hash: string
          response_body: Json
          status_code: number
        }
        Insert: {
          admin_id: string
          created_at?: string
          expires_at?: string
          id?: string
          idempotency_key: string
          request_hash: string
          response_body: Json
          status_code: number
        }
        Update: {
          admin_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          idempotency_key?: string
          request_hash?: string
          response_body?: Json
          status_code?: number
        }
        Relationships: []
      }
      api_key_audit_logs: {
        Row: {
          action: string
          api_key_id: string | null
          created_at: string | null
          id: string
          ip_address: string | null
          new_values: Json | null
          old_values: Json | null
          performed_by: string | null
          user_agent: string | null
        }
        Insert: {
          action: string
          api_key_id?: string | null
          created_at?: string | null
          id?: string
          ip_address?: string | null
          new_values?: Json | null
          old_values?: Json | null
          performed_by?: string | null
          user_agent?: string | null
        }
        Update: {
          action?: string
          api_key_id?: string | null
          created_at?: string | null
          id?: string
          ip_address?: string | null
          new_values?: Json | null
          old_values?: Json | null
          performed_by?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "api_key_audit_logs_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "admin_api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "api_key_audit_logs_performed_by_fkey"
            columns: ["performed_by"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "api_key_audit_logs_performed_by_fkey"
            columns: ["performed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "api_key_audit_logs_performed_by_fkey"
            columns: ["performed_by"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      api_usage_metrics: {
        Row: {
          admin_id: string
          api_key_id: string
          created_at: string
          endpoint: string
          error_message: string | null
          id: string
          idempotency_key: string | null
          ip_address: string | null
          method: string
          request_size_bytes: number | null
          response_time_ms: number | null
          status_code: number
        }
        Insert: {
          admin_id: string
          api_key_id: string
          created_at?: string
          endpoint?: string
          error_message?: string | null
          id?: string
          idempotency_key?: string | null
          ip_address?: string | null
          method?: string
          request_size_bytes?: number | null
          response_time_ms?: number | null
          status_code: number
        }
        Update: {
          admin_id?: string
          api_key_id?: string
          created_at?: string
          endpoint?: string
          error_message?: string | null
          id?: string
          idempotency_key?: string | null
          ip_address?: string | null
          method?: string
          request_size_bytes?: number | null
          response_time_ms?: number | null
          status_code?: number
        }
        Relationships: [
          {
            foreignKeyName: "api_usage_metrics_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "admin_api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          ip_address: string | null
          new_data: Json | null
          old_data: Json | null
          user_agent: string | null
          user_id: string
        }
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          ip_address?: string | null
          new_data?: Json | null
          old_data?: Json | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          ip_address?: string | null
          new_data?: Json | null
          old_data?: Json | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      chat_conversations: {
        Row: {
          created_at: string | null
          id: string
          last_message_at: string | null
          participant_1: string
          participant_2: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          last_message_at?: string | null
          participant_1: string
          participant_2: string
        }
        Update: {
          created_at?: string | null
          id?: string
          last_message_at?: string | null
          participant_1?: string
          participant_2?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_conversations_participant_1_fkey"
            columns: ["participant_1"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_conversations_participant_1_fkey"
            columns: ["participant_1"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_conversations_participant_1_fkey"
            columns: ["participant_1"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_conversations_participant_2_fkey"
            columns: ["participant_2"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_conversations_participant_2_fkey"
            columns: ["participant_2"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_conversations_participant_2_fkey"
            columns: ["participant_2"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          attachment_url: string | null
          created_at: string | null
          id: string
          message: string
          read: boolean | null
          recipient_id: string
          sender_id: string
        }
        Insert: {
          attachment_url?: string | null
          created_at?: string | null
          id?: string
          message: string
          read?: boolean | null
          recipient_id: string
          sender_id: string
        }
        Update: {
          attachment_url?: string | null
          created_at?: string | null
          id?: string
          message?: string
          read?: boolean | null
          recipient_id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_submissions: {
        Row: {
          created_at: string
          email: string
          id: string
          message: string
          name: string
          phone: string | null
          responded_at: string | null
          responded_by: string | null
          status: string
          subject: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          message: string
          name: string
          phone?: string | null
          responded_at?: string | null
          responded_by?: string | null
          status?: string
          subject: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          message?: string
          name?: string
          phone?: string | null
          responded_at?: string | null
          responded_by?: string | null
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_submissions_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_submissions_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contact_submissions_responded_by_fkey"
            columns: ["responded_by"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_pricing_tiers: {
        Row: {
          color: string
          created_at: string
          description: string | null
          id: string
          is_system: boolean
          label: string
          sort_order: number
          updated_at: string
          value: string
        }
        Insert: {
          color?: string
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          label: string
          sort_order?: number
          updated_at?: string
          value: string
        }
        Update: {
          color?: string
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          label?: string
          sort_order?: number
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      custom_agent_pricing_tiers: {
        Row: {
          color: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          label: string
          updated_at: string
          value: string
        }
        Insert: {
          color?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          label: string
          updated_at?: string
          value: string
        }
        Update: {
          color?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          label?: string
          updated_at?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_agent_pricing_tiers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_agent_pricing_tiers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_agent_pricing_tiers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_carts: {
        Row: {
          agent_id: string
          created_at: string
          id: string
          items: Json
          session_id: string
          updated_at: string
        }
        Insert: {
          agent_id: string
          created_at?: string
          id?: string
          items?: Json
          session_id: string
          updated_at?: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          id?: string
          items?: Json
          session_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_carts_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_carts_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_carts_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      data_plan_tier_pricing: {
        Row: {
          created_at: string
          id: string
          is_out_of_stock: boolean | null
          plan_id: string
          price: number
          pricing_tier: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_out_of_stock?: boolean | null
          plan_id: string
          price?: number
          pricing_tier: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_out_of_stock?: boolean | null
          plan_id?: string
          price?: number
          pricing_tier?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "data_plan_tier_pricing_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "data_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      data_plans: {
        Row: {
          base_price: number
          created_at: string
          id: string
          is_active: boolean | null
          network_id: string
          size_gb: number
          updated_at: string
        }
        Insert: {
          base_price: number
          created_at?: string
          id?: string
          is_active?: boolean | null
          network_id: string
          size_gb: number
          updated_at?: string
        }
        Update: {
          base_price?: number
          created_at?: string
          id?: string
          is_active?: boolean | null
          network_id?: string
          size_gb?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "data_plans_network_id_fkey"
            columns: ["network_id"]
            isOneToOne: false
            referencedRelation: "networks"
            referencedColumns: ["id"]
          },
        ]
      }
      external_api_logs: {
        Row: {
          action: string
          created_at: string
          error_message: string | null
          external_reference: string | null
          id: string
          processing_time_ms: number | null
          provider_id: string | null
          request_payload: Json | null
          response_payload: Json | null
          status: string
          transaction_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          error_message?: string | null
          external_reference?: string | null
          id?: string
          processing_time_ms?: number | null
          provider_id?: string | null
          request_payload?: Json | null
          response_payload?: Json | null
          status: string
          transaction_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          error_message?: string | null
          external_reference?: string | null
          id?: string
          processing_time_ms?: number | null
          provider_id?: string | null
          request_payload?: Json | null
          response_payload?: Json | null
          status?: string
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "external_api_logs_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "external_api_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "external_api_logs_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      external_api_providers: {
        Row: {
          api_key_encrypted: string | null
          api_key_hash: string
          api_key_prefix: string
          api_url: string
          auth_header_name: string | null
          auth_type: string | null
          auth_value_prefix: string | null
          created_at: string
          created_by: string | null
          cron_enabled: boolean | null
          cron_interval_seconds: number | null
          custom_handler: string | null
          description: string | null
          id: string
          is_active: boolean | null
          last_run_at: string | null
          last_run_message: string | null
          last_run_status: string | null
          max_capacity: number | null
          min_capacity: number | null
          name: string
          network_filter: string[] | null
          orders_failed: number | null
          orders_processed: number | null
          request_body_template: Json | null
          request_headers: Json | null
          request_method: string | null
          response_error_path: string | null
          response_message_path: string | null
          response_reference_path: string | null
          response_success_path: string | null
          response_success_value: string | null
          slug: string
          status_check_auth_in_query: boolean | null
          status_check_body_template: Json | null
          status_check_method: string | null
          status_check_url: string | null
          status_response_completed_values: string[] | null
          status_response_failed_values: string[] | null
          status_response_is_completed_path: string | null
          status_response_status_path: string | null
          updated_at: string
        }
        Insert: {
          api_key_encrypted?: string | null
          api_key_hash: string
          api_key_prefix: string
          api_url: string
          auth_header_name?: string | null
          auth_type?: string | null
          auth_value_prefix?: string | null
          created_at?: string
          created_by?: string | null
          cron_enabled?: boolean | null
          cron_interval_seconds?: number | null
          custom_handler?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          last_run_at?: string | null
          last_run_message?: string | null
          last_run_status?: string | null
          max_capacity?: number | null
          min_capacity?: number | null
          name: string
          network_filter?: string[] | null
          orders_failed?: number | null
          orders_processed?: number | null
          request_body_template?: Json | null
          request_headers?: Json | null
          request_method?: string | null
          response_error_path?: string | null
          response_message_path?: string | null
          response_reference_path?: string | null
          response_success_path?: string | null
          response_success_value?: string | null
          slug: string
          status_check_auth_in_query?: boolean | null
          status_check_body_template?: Json | null
          status_check_method?: string | null
          status_check_url?: string | null
          status_response_completed_values?: string[] | null
          status_response_failed_values?: string[] | null
          status_response_is_completed_path?: string | null
          status_response_status_path?: string | null
          updated_at?: string
        }
        Update: {
          api_key_encrypted?: string | null
          api_key_hash?: string
          api_key_prefix?: string
          api_url?: string
          auth_header_name?: string | null
          auth_type?: string | null
          auth_value_prefix?: string | null
          created_at?: string
          created_by?: string | null
          cron_enabled?: boolean | null
          cron_interval_seconds?: number | null
          custom_handler?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          last_run_at?: string | null
          last_run_message?: string | null
          last_run_status?: string | null
          max_capacity?: number | null
          min_capacity?: number | null
          name?: string
          network_filter?: string[] | null
          orders_failed?: number | null
          orders_processed?: number | null
          request_body_template?: Json | null
          request_headers?: Json | null
          request_method?: string | null
          response_error_path?: string | null
          response_message_path?: string | null
          response_reference_path?: string | null
          response_success_path?: string | null
          response_success_value?: string | null
          slug?: string
          status_check_auth_in_query?: boolean | null
          status_check_body_template?: Json | null
          status_check_method?: string | null
          status_check_url?: string | null
          status_response_completed_values?: string[] | null
          status_response_failed_values?: string[] | null
          status_response_is_completed_path?: string | null
          status_response_status_path?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "external_api_providers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "external_api_providers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "external_api_providers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      login_history: {
        Row: {
          created_at: string | null
          device_info: string | null
          id: string
          ip_address: string | null
          location: string | null
          login_method: string | null
          status: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          device_info?: string | null
          id?: string
          ip_address?: string | null
          location?: string | null
          login_method?: string | null
          status?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          device_info?: string | null
          id?: string
          ip_address?: string | null
          location?: string | null
          login_method?: string | null
          status?: string | null
          user_id?: string
        }
        Relationships: []
      }
      low_balance_alerts: {
        Row: {
          created_at: string | null
          id: string
          is_enabled: boolean | null
          last_notified_at: string | null
          threshold: number
          updated_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          is_enabled?: boolean | null
          last_notified_at?: string | null
          threshold?: number
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          is_enabled?: boolean | null
          last_notified_at?: string | null
          threshold?: number
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      networks: {
        Row: {
          created_at: string
          id: string
          is_active: boolean | null
          logo_url: string | null
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean | null
          logo_url?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean | null
          logo_url?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      notification_preferences: {
        Row: {
          commission_alerts: boolean | null
          created_at: string | null
          email_enabled: boolean | null
          id: string
          order_updates: boolean | null
          promotional: boolean | null
          push_enabled: boolean | null
          sms_enabled: boolean | null
          updated_at: string | null
          user_id: string
          wallet_alerts: boolean | null
        }
        Insert: {
          commission_alerts?: boolean | null
          created_at?: string | null
          email_enabled?: boolean | null
          id?: string
          order_updates?: boolean | null
          promotional?: boolean | null
          push_enabled?: boolean | null
          sms_enabled?: boolean | null
          updated_at?: string | null
          user_id: string
          wallet_alerts?: boolean | null
        }
        Update: {
          commission_alerts?: boolean | null
          created_at?: string | null
          email_enabled?: boolean | null
          id?: string
          order_updates?: boolean | null
          promotional?: boolean | null
          push_enabled?: boolean | null
          sms_enabled?: boolean | null
          updated_at?: string | null
          user_id?: string
          wallet_alerts?: boolean | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string | null
          data: Json | null
          id: string
          message: string
          read: boolean | null
          title: string
          type: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          data?: Json | null
          id?: string
          message: string
          read?: boolean | null
          title: string
          type?: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          data?: Json | null
          id?: string
          message?: string
          read?: boolean | null
          title?: string
          type?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      operation_gates: {
        Row: {
          created_at: string
          description: string | null
          disabled_at: string | null
          disabled_by: string | null
          disabled_reason: string | null
          display_name: string
          gate_key: string
          id: string
          is_enabled: boolean
          requires_2fa: boolean
          scheduled_resume_at: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          disabled_at?: string | null
          disabled_by?: string | null
          disabled_reason?: string | null
          display_name: string
          gate_key: string
          id?: string
          is_enabled?: boolean
          requires_2fa?: boolean
          scheduled_resume_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          disabled_at?: string | null
          disabled_by?: string | null
          disabled_reason?: string | null
          display_name?: string
          gate_key?: string
          id?: string
          is_enabled?: boolean
          requires_2fa?: boolean
          scheduled_resume_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "operation_gates_disabled_by_fkey"
            columns: ["disabled_by"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operation_gates_disabled_by_fkey"
            columns: ["disabled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operation_gates_disabled_by_fkey"
            columns: ["disabled_by"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      order_notes: {
        Row: {
          created_at: string
          id: string
          message: string
          note_type: string
          transaction_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          message: string
          note_type?: string
          transaction_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          note_type?: string
          transaction_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_notes_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      otp_codes: {
        Row: {
          attempt_count: number
          code_hash: string
          created_at: string
          expires_at: string
          id: string
          is_verified: boolean
          phone_number: string
        }
        Insert: {
          attempt_count?: number
          code_hash: string
          created_at?: string
          expires_at: string
          id?: string
          is_verified?: boolean
          phone_number: string
        }
        Update: {
          attempt_count?: number
          code_hash?: string
          created_at?: string
          expires_at?: string
          id?: string
          is_verified?: boolean
          phone_number?: string
        }
        Relationships: []
      }
      pending_manual_topups: {
        Row: {
          amount: number
          created_at: string
          credited_at: string | null
          expires_at: string
          id: string
          matched_at: string | null
          momo_transaction_id: string | null
          reference_code: string
          sender_name: string | null
          status: string
          submitted_transaction_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          credited_at?: string | null
          expires_at?: string
          id?: string
          matched_at?: string | null
          momo_transaction_id?: string | null
          reference_code: string
          sender_name?: string | null
          status?: string
          submitted_transaction_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          credited_at?: string | null
          expires_at?: string
          id?: string
          matched_at?: string | null
          momo_transaction_id?: string | null
          reference_code?: string
          sender_name?: string | null
          status?: string
          submitted_transaction_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_settings: {
        Row: {
          created_at: string
          description: string | null
          id: string
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          key: string
          updated_at?: string
          value?: Json
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      product_categories: {
        Row: {
          created_at: string
          icon: string | null
          id: string
          is_active: boolean | null
          name: string
          owner_id: string
          parent_id: string | null
          slug: string
          sort_order: number | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          owner_id: string
          parent_id?: string | null
          slug: string
          sort_order?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          icon?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          owner_id?: string
          parent_id?: string | null
          slug?: string
          sort_order?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_categories_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_categories_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_categories_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "product_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          agent_approval_required: boolean | null
          avatar_url: string | null
          brand_font_family: string | null
          brand_primary_color: string | null
          brand_secondary_color: string | null
          business_favicon_url: string | null
          business_logo_dark_url: string | null
          business_logo_url: string | null
          business_name: string | null
          business_slug: string | null
          can_have_sub_agents: boolean
          created_at: string
          email: string
          email_sender_logo_url: string | null
          email_sender_name: string | null
          full_name: string | null
          id: string
          is_approved: boolean | null
          parent_id: string | null
          phone_number: string | null
          pin_hash: string | null
          powered_by_enabled: boolean | null
          pricing_tier: string | null
          role: Database["public"]["Enums"]["app_role"]
          session_revoked_at: string | null
          store_accent_color: string | null
          store_banner_url: string | null
          store_description: string | null
          store_is_active: boolean | null
          store_logo_url: string | null
          store_name: string | null
          store_primary_color: string | null
          store_support_whatsapp: string | null
          store_theme_preset: string | null
          store_username: string | null
          support_email: string | null
          updated_at: string
          welcome_message: string | null
          whatsapp_community_link: string | null
          whatsapp_number: string | null
        }
        Insert: {
          agent_approval_required?: boolean | null
          avatar_url?: string | null
          brand_font_family?: string | null
          brand_primary_color?: string | null
          brand_secondary_color?: string | null
          business_favicon_url?: string | null
          business_logo_dark_url?: string | null
          business_logo_url?: string | null
          business_name?: string | null
          business_slug?: string | null
          can_have_sub_agents?: boolean
          created_at?: string
          email: string
          email_sender_logo_url?: string | null
          email_sender_name?: string | null
          full_name?: string | null
          id: string
          is_approved?: boolean | null
          parent_id?: string | null
          phone_number?: string | null
          pin_hash?: string | null
          powered_by_enabled?: boolean | null
          pricing_tier?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          session_revoked_at?: string | null
          store_accent_color?: string | null
          store_banner_url?: string | null
          store_description?: string | null
          store_is_active?: boolean | null
          store_logo_url?: string | null
          store_name?: string | null
          store_primary_color?: string | null
          store_support_whatsapp?: string | null
          store_theme_preset?: string | null
          store_username?: string | null
          support_email?: string | null
          updated_at?: string
          welcome_message?: string | null
          whatsapp_community_link?: string | null
          whatsapp_number?: string | null
        }
        Update: {
          agent_approval_required?: boolean | null
          avatar_url?: string | null
          brand_font_family?: string | null
          brand_primary_color?: string | null
          brand_secondary_color?: string | null
          business_favicon_url?: string | null
          business_logo_dark_url?: string | null
          business_logo_url?: string | null
          business_name?: string | null
          business_slug?: string | null
          can_have_sub_agents?: boolean
          created_at?: string
          email?: string
          email_sender_logo_url?: string | null
          email_sender_name?: string | null
          full_name?: string | null
          id?: string
          is_approved?: boolean | null
          parent_id?: string | null
          phone_number?: string | null
          pin_hash?: string | null
          powered_by_enabled?: boolean | null
          pricing_tier?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          session_revoked_at?: string | null
          store_accent_color?: string | null
          store_banner_url?: string | null
          store_description?: string | null
          store_is_active?: boolean | null
          store_logo_url?: string | null
          store_name?: string | null
          store_primary_color?: string | null
          store_support_whatsapp?: string | null
          store_theme_preset?: string | null
          store_username?: string | null
          support_email?: string | null
          updated_at?: string
          welcome_message?: string | null
          whatsapp_community_link?: string | null
          whatsapp_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_costs: {
        Row: {
          created_at: string
          id: string
          network_id: string
          notes: string | null
          provider_cost: number
          size_gb: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          network_id: string
          notes?: string | null
          provider_cost?: number
          size_gb: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          network_id?: string
          notes?: string | null
          provider_cost?: number
          size_gb?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_costs_network_id_fkey"
            columns: ["network_id"]
            isOneToOne: false
            referencedRelation: "networks"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          is_active: boolean | null
          p256dh: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          is_active?: boolean | null
          p256dh: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          is_active?: boolean | null
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      referral_conversions: {
        Row: {
          created_at: string
          first_transaction_at: string | null
          id: string
          referral_code: string
          referral_type: string
          referred_id: string
          referrer_id: string
          status: string
          total_transactions: number | null
          total_volume: number | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          first_transaction_at?: string | null
          id?: string
          referral_code: string
          referral_type: string
          referred_id: string
          referrer_id: string
          status?: string
          total_transactions?: number | null
          total_volume?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          first_transaction_at?: string | null
          id?: string
          referral_code?: string
          referral_type?: string
          referred_id?: string
          referrer_id?: string
          status?: string
          total_transactions?: number | null
          total_volume?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      result_checker_pins: {
        Row: {
          admin_id: string
          created_at: string
          exam_type: string
          id: string
          notes: string | null
          pin: string
          price: number
          serial_number: string
          sold_at: string | null
          sold_to: string | null
          status: string
          updated_at: string
        }
        Insert: {
          admin_id: string
          created_at?: string
          exam_type: string
          id?: string
          notes?: string | null
          pin: string
          price: number
          serial_number: string
          sold_at?: string | null
          sold_to?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          admin_id?: string
          created_at?: string
          exam_type?: string
          id?: string
          notes?: string | null
          pin?: string
          price?: number
          serial_number?: string
          sold_at?: string | null
          sold_to?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "result_checker_pins_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_checker_pins_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_checker_pins_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_checker_pins_sold_to_fkey"
            columns: ["sold_to"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_checker_pins_sold_to_fkey"
            columns: ["sold_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_checker_pins_sold_to_fkey"
            columns: ["sold_to"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      result_checker_sales: {
        Row: {
          admin_id: string
          admin_wallet_transaction_id: string | null
          agent_id: string
          agent_wallet_transaction_id: string | null
          amount: number
          created_at: string
          exam_type: string
          id: string
          pin_id: string
        }
        Insert: {
          admin_id: string
          admin_wallet_transaction_id?: string | null
          agent_id: string
          agent_wallet_transaction_id?: string | null
          amount: number
          created_at?: string
          exam_type: string
          id?: string
          pin_id: string
        }
        Update: {
          admin_id?: string
          admin_wallet_transaction_id?: string | null
          agent_id?: string
          agent_wallet_transaction_id?: string | null
          amount?: number
          created_at?: string
          exam_type?: string
          id?: string
          pin_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "result_checker_sales_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_checker_sales_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_checker_sales_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_checker_sales_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_checker_sales_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_checker_sales_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_checker_sales_pin_id_fkey"
            columns: ["pin_id"]
            isOneToOne: false
            referencedRelation: "result_checker_pins"
            referencedColumns: ["id"]
          },
        ]
      }
      results_checker_pricing: {
        Row: {
          admin_id: string
          created_at: string
          id: string
          is_active: boolean | null
          price: number
          product_id: string
          updated_at: string
        }
        Insert: {
          admin_id: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          price: number
          product_id: string
          updated_at?: string
        }
        Update: {
          admin_id?: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          price?: number
          product_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "results_checker_pricing_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "results_checker_pricing_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "results_checker_pricing_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "results_checker_pricing_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "results_checker_products"
            referencedColumns: ["id"]
          },
        ]
      }
      results_checker_products: {
        Row: {
          created_at: string
          exam_type: string
          id: string
          name: string
          updated_at: string
          year: number | null
        }
        Insert: {
          created_at?: string
          exam_type: string
          id?: string
          name: string
          updated_at?: string
          year?: number | null
        }
        Update: {
          created_at?: string
          exam_type?: string
          id?: string
          name?: string
          updated_at?: string
          year?: number | null
        }
        Relationships: []
      }
      sms_delivery_logs: {
        Row: {
          created_at: string
          id: string
          message: string
          notification_type: string | null
          provider_response: Json | null
          recipient: string
          status: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          message: string
          notification_type?: string | null
          provider_response?: Json | null
          recipient: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          notification_type?: string | null
          provider_response?: Json | null
          recipient?: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sms_delivery_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sms_delivery_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sms_delivery_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      store_products: {
        Row: {
          category: string | null
          created_at: string
          description: string | null
          gallery_urls: string[] | null
          has_variants: boolean | null
          id: string
          image_url: string | null
          is_active: boolean | null
          is_featured: boolean | null
          is_promoted: boolean | null
          name: string
          owner_id: string
          price: number
          sku: string | null
          sort_order: number | null
          stock_quantity: number | null
          subcategory: string | null
          tags: string[] | null
          updated_at: string
          variants: Json | null
        }
        Insert: {
          category?: string | null
          created_at?: string
          description?: string | null
          gallery_urls?: string[] | null
          has_variants?: boolean | null
          id?: string
          image_url?: string | null
          is_active?: boolean | null
          is_featured?: boolean | null
          is_promoted?: boolean | null
          name: string
          owner_id: string
          price: number
          sku?: string | null
          sort_order?: number | null
          stock_quantity?: number | null
          subcategory?: string | null
          tags?: string[] | null
          updated_at?: string
          variants?: Json | null
        }
        Update: {
          category?: string | null
          created_at?: string
          description?: string | null
          gallery_urls?: string[] | null
          has_variants?: boolean | null
          id?: string
          image_url?: string | null
          is_active?: boolean | null
          is_featured?: boolean | null
          is_promoted?: boolean | null
          name?: string
          owner_id?: string
          price?: number
          sku?: string | null
          sort_order?: number | null
          stock_quantity?: number | null
          subcategory?: string | null
          tags?: string[] | null
          updated_at?: string
          variants?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "store_products_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_products_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_products_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      storefront_orders: {
        Row: {
          agent_id: string
          amount: number
          commission_credited: boolean | null
          commission_error: string | null
          created_at: string | null
          customer_name: string | null
          customer_phone: string
          id: string
          moolre_transaction_id: string | null
          notes: string | null
          order_type: string
          payment_reference: string | null
          payment_status: string | null
          product_details: Json
          status: string | null
          updated_at: string | null
        }
        Insert: {
          agent_id: string
          amount: number
          commission_credited?: boolean | null
          commission_error?: string | null
          created_at?: string | null
          customer_name?: string | null
          customer_phone: string
          id?: string
          moolre_transaction_id?: string | null
          notes?: string | null
          order_type: string
          payment_reference?: string | null
          payment_status?: string | null
          product_details: Json
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          agent_id?: string
          amount?: number
          commission_credited?: boolean | null
          commission_error?: string | null
          created_at?: string | null
          customer_name?: string | null
          customer_phone?: string
          id?: string
          moolre_transaction_id?: string | null
          notes?: string | null
          order_type?: string
          payment_reference?: string | null
          payment_status?: string | null
          product_details?: Json
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "storefront_orders_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "storefront_orders_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "storefront_orders_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      storefront_payment_intents: {
        Row: {
          agent_id: string
          amount: number
          created_at: string
          customer_name: string | null
          customer_phone: string
          expires_at: string
          id: string
          moolre_transaction_id: string | null
          order_type: string
          payer_phone: string
          payment_reference: string
          payment_status: string
          product_details: Json
          updated_at: string
        }
        Insert: {
          agent_id: string
          amount: number
          created_at?: string
          customer_name?: string | null
          customer_phone: string
          expires_at?: string
          id?: string
          moolre_transaction_id?: string | null
          order_type: string
          payer_phone: string
          payment_reference: string
          payment_status?: string
          product_details?: Json
          updated_at?: string
        }
        Update: {
          agent_id?: string
          amount?: number
          created_at?: string
          customer_name?: string | null
          customer_phone?: string
          expires_at?: string
          id?: string
          moolre_transaction_id?: string | null
          order_type?: string
          payer_phone?: string
          payment_reference?: string
          payment_status?: string
          product_details?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "storefront_payment_intents_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "storefront_payment_intents_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "storefront_payment_intents_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      streaming_product_pricing: {
        Row: {
          admin_id: string
          created_at: string
          id: string
          is_active: boolean | null
          price: number
          product_id: string
          updated_at: string
        }
        Insert: {
          admin_id: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          price: number
          product_id: string
          updated_at?: string
        }
        Update: {
          admin_id?: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          price?: number
          product_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "streaming_product_pricing_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streaming_product_pricing_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streaming_product_pricing_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streaming_product_pricing_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "streaming_products"
            referencedColumns: ["id"]
          },
        ]
      }
      streaming_products: {
        Row: {
          created_at: string
          description: string | null
          duration_days: number
          id: string
          is_active: boolean | null
          name: string
          thumbnail_url: string | null
          type: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          duration_days?: number
          id?: string
          is_active?: boolean | null
          name: string
          thumbnail_url?: string | null
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          duration_days?: number
          id?: string
          is_active?: boolean | null
          name?: string
          thumbnail_url?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      streaming_subscriptions: {
        Row: {
          admin_id: string
          agent_id: string
          approved_at: string | null
          approved_by: string | null
          created_at: string
          expiry_date: string | null
          id: string
          price_at_request: number
          product_id: string
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          request_created_at: string
          request_status: string
          start_date: string | null
          subscription_status: string | null
          updated_at: string
        }
        Insert: {
          admin_id: string
          agent_id: string
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          expiry_date?: string | null
          id?: string
          price_at_request: number
          product_id: string
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          request_created_at?: string
          request_status?: string
          start_date?: string | null
          subscription_status?: string | null
          updated_at?: string
        }
        Update: {
          admin_id?: string
          agent_id?: string
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          expiry_date?: string | null
          id?: string
          price_at_request?: number
          product_id?: string
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          request_created_at?: string
          request_status?: string
          start_date?: string | null
          subscription_status?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "streaming_subscriptions_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streaming_subscriptions_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streaming_subscriptions_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streaming_subscriptions_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streaming_subscriptions_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streaming_subscriptions_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streaming_subscriptions_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streaming_subscriptions_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streaming_subscriptions_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streaming_subscriptions_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "streaming_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streaming_subscriptions_rejected_by_fkey"
            columns: ["rejected_by"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streaming_subscriptions_rejected_by_fkey"
            columns: ["rejected_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "streaming_subscriptions_rejected_by_fkey"
            columns: ["rejected_by"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      sunday_mtn_pricing: {
        Row: {
          created_at: string
          id: string
          plan_id: string
          pricing_tier: string
          sunday_price: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          plan_id: string
          pricing_tier: string
          sunday_price: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          plan_id?: string
          pricing_tier?: string
          sunday_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sunday_mtn_pricing_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "data_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      sunday_pricing_settings: {
        Row: {
          created_at: string
          force_override: boolean
          force_override_at: string | null
          force_override_by: string | null
          force_override_value: boolean | null
          id: string
          is_active: boolean
          switch_hour: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          force_override?: boolean
          force_override_at?: string | null
          force_override_by?: string | null
          force_override_value?: boolean | null
          id?: string
          is_active?: boolean
          switch_hour?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          force_override?: boolean
          force_override_at?: string | null
          force_override_by?: string | null
          force_override_value?: boolean | null
          id?: string
          is_active?: boolean
          switch_hour?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sunday_pricing_settings_force_override_by_fkey"
            columns: ["force_override_by"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sunday_pricing_settings_force_override_by_fkey"
            columns: ["force_override_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sunday_pricing_settings_force_override_by_fkey"
            columns: ["force_override_by"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          assigned_to: string | null
          created_at: string | null
          description: string
          id: string
          priority: string
          status: string
          subject: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          assigned_to?: string | null
          created_at?: string | null
          description: string
          id?: string
          priority?: string
          status?: string
          subject: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string | null
          description?: string
          id?: string
          priority?: string
          status?: string
          subject?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      ticket_messages: {
        Row: {
          created_at: string | null
          id: string
          message: string
          ticket_id: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          message: string
          ticket_id: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          message?: string
          ticket_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ticket_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      tier_upgrade_payments: {
        Row: {
          amount: number
          completed_at: string | null
          created_at: string
          from_tier: string
          id: string
          reference: string
          status: string
          to_tier: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount: number
          completed_at?: string | null
          created_at?: string
          from_tier: string
          id?: string
          reference: string
          status?: string
          to_tier: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          completed_at?: string | null
          created_at?: string
          from_tier?: string
          id?: string
          reference?: string
          status?: string
          to_tier?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
          amount: number
          balance_after: number | null
          balance_before: number | null
          commission_earned_by_parent: number | null
          created_at: string
          description: string | null
          external_processed_at: string | null
          external_provider_id: string | null
          external_reference: string | null
          external_status: string | null
          external_status_checked_at: string | null
          id: string
          idempotency_key: string | null
          initiated_by: string | null
          initiated_by_name: string | null
          ip_address: string | null
          metadata: Json | null
          phone_number: string | null
          plan_id: string | null
          reference: string | null
          refund_reason: string | null
          refund_reference: string | null
          refunded_at: string | null
          refunded_by: string | null
          related_order_id: string | null
          source: string | null
          status: Database["public"]["Enums"]["transaction_status"]
          trashed_at: string | null
          trashed_by: string | null
          type: Database["public"]["Enums"]["transaction_type"]
          user_id: string
        }
        Insert: {
          amount: number
          balance_after?: number | null
          balance_before?: number | null
          commission_earned_by_parent?: number | null
          created_at?: string
          description?: string | null
          external_processed_at?: string | null
          external_provider_id?: string | null
          external_reference?: string | null
          external_status?: string | null
          external_status_checked_at?: string | null
          id?: string
          idempotency_key?: string | null
          initiated_by?: string | null
          initiated_by_name?: string | null
          ip_address?: string | null
          metadata?: Json | null
          phone_number?: string | null
          plan_id?: string | null
          reference?: string | null
          refund_reason?: string | null
          refund_reference?: string | null
          refunded_at?: string | null
          refunded_by?: string | null
          related_order_id?: string | null
          source?: string | null
          status?: Database["public"]["Enums"]["transaction_status"]
          trashed_at?: string | null
          trashed_by?: string | null
          type: Database["public"]["Enums"]["transaction_type"]
          user_id: string
        }
        Update: {
          amount?: number
          balance_after?: number | null
          balance_before?: number | null
          commission_earned_by_parent?: number | null
          created_at?: string
          description?: string | null
          external_processed_at?: string | null
          external_provider_id?: string | null
          external_reference?: string | null
          external_status?: string | null
          external_status_checked_at?: string | null
          id?: string
          idempotency_key?: string | null
          initiated_by?: string | null
          initiated_by_name?: string | null
          ip_address?: string | null
          metadata?: Json | null
          phone_number?: string | null
          plan_id?: string | null
          reference?: string | null
          refund_reason?: string | null
          refund_reference?: string | null
          refunded_at?: string | null
          refunded_by?: string | null
          related_order_id?: string | null
          source?: string | null
          status?: Database["public"]["Enums"]["transaction_status"]
          trashed_at?: string | null
          trashed_by?: string | null
          type?: Database["public"]["Enums"]["transaction_type"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_external_provider_id_fkey"
            columns: ["external_provider_id"]
            isOneToOne: false
            referencedRelation: "external_api_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_initiated_by_fkey"
            columns: ["initiated_by"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_initiated_by_fkey"
            columns: ["initiated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_initiated_by_fkey"
            columns: ["initiated_by"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "data_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      tutorials: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean | null
          sort_order: number | null
          thumbnail_url: string | null
          title: string
          updated_at: string
          visibility: string
          youtube_url: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          sort_order?: number | null
          thumbnail_url?: string | null
          title: string
          updated_at?: string
          visibility?: string
          youtube_url: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          sort_order?: number | null
          thumbnail_url?: string | null
          title?: string
          updated_at?: string
          visibility?: string
          youtube_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "tutorials_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tutorials_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tutorials_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      unmatched_momo_payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          matched_at: string | null
          matched_topup_id: string | null
          raw_message: string | null
          reference: string | null
          sender_name: string | null
          status: string
          transaction_id: string
          updated_at: string
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          matched_at?: string | null
          matched_topup_id?: string | null
          raw_message?: string | null
          reference?: string | null
          sender_name?: string | null
          status?: string
          transaction_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          matched_at?: string | null
          matched_topup_id?: string | null
          raw_message?: string | null
          reference?: string | null
          sender_name?: string | null
          status?: string
          transaction_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "unmatched_momo_payments_matched_topup_id_fkey"
            columns: ["matched_topup_id"]
            isOneToOne: false
            referencedRelation: "pending_manual_topups"
            referencedColumns: ["id"]
          },
        ]
      }
      user_2fa_settings: {
        Row: {
          backup_codes: string[] | null
          created_at: string | null
          id: string
          is_enabled: boolean | null
          last_verified_at: string | null
          secret: string | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          backup_codes?: string[] | null
          created_at?: string | null
          id?: string
          is_enabled?: boolean | null
          last_verified_at?: string | null
          secret?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          backup_codes?: string[] | null
          created_at?: string | null
          id?: string
          is_enabled?: boolean | null
          last_verified_at?: string | null
          secret?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_sessions: {
        Row: {
          created_at: string | null
          device_info: string | null
          id: string
          ip_address: string | null
          is_current: boolean | null
          last_active_at: string | null
          location: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          device_info?: string | null
          id?: string
          ip_address?: string | null
          is_current?: boolean | null
          last_active_at?: string | null
          location?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          device_info?: string | null
          id?: string
          ip_address?: string | null
          is_current?: boolean | null
          last_active_at?: string | null
          location?: string | null
          user_id?: string
        }
        Relationships: []
      }
      wallets: {
        Row: {
          balance: number
          commission_balance: number | null
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          balance?: number
          commission_balance?: number | null
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          balance?: number
          commission_balance?: number | null
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wallets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_logs: {
        Row: {
          created_at: string
          endpoint: string
          error_message: string | null
          external_ref: string | null
          headers: Json | null
          id: string
          ip_address: string | null
          method: string
          payload: Json | null
          processing_time_ms: number | null
          response_body: Json | null
          response_status: number | null
          source: string
          status: string
          transaction_id: string | null
        }
        Insert: {
          created_at?: string
          endpoint: string
          error_message?: string | null
          external_ref?: string | null
          headers?: Json | null
          id?: string
          ip_address?: string | null
          method?: string
          payload?: Json | null
          processing_time_ms?: number | null
          response_body?: Json | null
          response_status?: number | null
          source?: string
          status?: string
          transaction_id?: string | null
        }
        Update: {
          created_at?: string
          endpoint?: string
          error_message?: string | null
          external_ref?: string | null
          headers?: Json | null
          id?: string
          ip_address?: string | null
          method?: string
          payload?: Json | null
          processing_time_ms?: number | null
          response_body?: Json | null
          response_status?: number | null
          source?: string
          status?: string
          transaction_id?: string | null
        }
        Relationships: []
      }
      withdrawal_escrow: {
        Row: {
          amount: number
          balance_after: number | null
          balance_before: number | null
          created_at: string
          external_ref: string
          fee: number
          id: string
          moolre_response: Json | null
          moolre_transaction_id: string | null
          processed_at: string | null
          recipient_name: string | null
          recipient_phone: string
          refunded_at: string | null
          status: string
          total_debit: number
          user_id: string
        }
        Insert: {
          amount: number
          balance_after?: number | null
          balance_before?: number | null
          created_at?: string
          external_ref: string
          fee?: number
          id?: string
          moolre_response?: Json | null
          moolre_transaction_id?: string | null
          processed_at?: string | null
          recipient_name?: string | null
          recipient_phone: string
          refunded_at?: string | null
          status?: string
          total_debit: number
          user_id: string
        }
        Update: {
          amount?: number
          balance_after?: number | null
          balance_before?: number | null
          created_at?: string
          external_ref?: string
          fee?: number
          id?: string
          moolre_response?: Json | null
          moolre_transaction_id?: string | null
          processed_at?: string | null
          recipient_name?: string | null
          recipient_phone?: string
          refunded_at?: string | null
          status?: string
          total_debit?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "withdrawal_escrow_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "withdrawal_escrow_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "withdrawal_escrow_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      agent_leaderboard: {
        Row: {
          admin_id: string | null
          avatar_url: string | null
          full_name: string | null
          id: string | null
          rank_30d: number | null
          rank_7d: number | null
          transactions_30d: number | null
          transactions_7d: number | null
          volume_30d: number | null
          volume_7d: number | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_parent_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "agent_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_parent_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_parent_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "public_storefronts"
            referencedColumns: ["id"]
          },
        ]
      }
      public_store_products: {
        Row: {
          category: string | null
          created_at: string | null
          description: string | null
          gallery_urls: string[] | null
          has_variants: boolean | null
          id: string | null
          image_url: string | null
          is_active: boolean | null
          is_featured: boolean | null
          is_promoted: boolean | null
          name: string | null
          price: number | null
          sku: string | null
          sort_order: number | null
          stock_quantity: number | null
          subcategory: string | null
          tags: string[] | null
          updated_at: string | null
          variants: Json | null
        }
        Insert: {
          category?: string | null
          created_at?: string | null
          description?: string | null
          gallery_urls?: string[] | null
          has_variants?: boolean | null
          id?: string | null
          image_url?: string | null
          is_active?: boolean | null
          is_featured?: boolean | null
          is_promoted?: boolean | null
          name?: string | null
          price?: number | null
          sku?: string | null
          sort_order?: number | null
          stock_quantity?: number | null
          subcategory?: string | null
          tags?: string[] | null
          updated_at?: string | null
          variants?: Json | null
        }
        Update: {
          category?: string | null
          created_at?: string | null
          description?: string | null
          gallery_urls?: string[] | null
          has_variants?: boolean | null
          id?: string | null
          image_url?: string | null
          is_active?: boolean | null
          is_featured?: boolean | null
          is_promoted?: boolean | null
          name?: string | null
          price?: number | null
          sku?: string | null
          sort_order?: number | null
          stock_quantity?: number | null
          subcategory?: string | null
          tags?: string[] | null
          updated_at?: string | null
          variants?: Json | null
        }
        Relationships: []
      }
      public_storefronts: {
        Row: {
          business_name: string | null
          id: string | null
          store_accent_color: string | null
          store_banner_url: string | null
          store_description: string | null
          store_is_active: boolean | null
          store_logo_url: string | null
          store_name: string | null
          store_primary_color: string | null
          store_theme_preset: string | null
          store_username: string | null
        }
        Insert: {
          business_name?: string | null
          id?: string | null
          store_accent_color?: string | null
          store_banner_url?: string | null
          store_description?: string | null
          store_is_active?: boolean | null
          store_logo_url?: string | null
          store_name?: string | null
          store_primary_color?: string | null
          store_theme_preset?: string | null
          store_username?: string | null
        }
        Update: {
          business_name?: string | null
          id?: string | null
          store_accent_color?: string | null
          store_banner_url?: string | null
          store_description?: string | null
          store_is_active?: boolean | null
          store_logo_url?: string | null
          store_name?: string | null
          store_primary_color?: string | null
          store_theme_preset?: string | null
          store_username?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      cancel_storefront_order: {
        Args: { p_agent_id: string; p_is_admin?: boolean; p_order_id: string }
        Returns: Json
      }
      check_action_rate_limit: {
        Args: {
          _action: string
          _max_count: number
          _user_id: string
          _window_seconds: number
        }
        Returns: boolean
      }
      check_otp_rate_limit: { Args: { p_phone_number: string }; Returns: Json }
      check_phone_exists: { Args: { p_phone: string }; Returns: Json }
      check_store_username_available: {
        Args: { p_user_id: string; p_username: string }
        Returns: boolean
      }
      cleanup_expired_carts: { Args: never; Returns: undefined }
      cleanup_expired_idempotency_keys: { Args: never; Returns: undefined }
      cleanup_expired_otps: { Args: never; Returns: undefined }
      cleanup_old_notifications: { Args: never; Returns: undefined }
      complete_withdrawal: {
        Args: {
          p_escrow_id: string
          p_moolre_response?: Json
          p_moolre_transaction_id?: string
          p_success: boolean
        }
        Returns: Json
      }
      create_admin_api_key: {
        Args: { _admin_id: string; _name?: string }
        Returns: Json
      }
      create_agent_api_key: {
        Args: { _agent_id: string; _name?: string }
        Returns: Json
      }
      credit_admin_commission_safe: {
        Args: {
          p_admin_id: string
          p_amount: number
          p_order_id: string
          p_source?: string
        }
        Returns: Json
      }
      credit_wallet: {
        Args: {
          p_amount: number
          p_description?: string
          p_idempotency_key?: string
          p_initiated_by?: string
          p_reference: string
          p_user_id: string
        }
        Returns: Json
      }
      credit_wallet_commission: {
        Args: { p_amount: number; p_reference?: string; p_user_id: string }
        Returns: Json
      }
      debit_commission_balance: {
        Args: {
          p_amount: number
          p_description?: string
          p_reference?: string
          p_user_id: string
        }
        Returns: Json
      }
      purchase_result_checker_pin: {
        Args: { p_exam_type: string }
        Returns: Json
      }
      apply_checker_platform_price_update: {
        Args: {
          p_super_admin_id: string
          p_wassce_price: number
          p_bece_price: number
          p_is_wassce_active: boolean
          p_is_bece_active: boolean
        }
        Returns: Json
      }
      debit_wallet:
        | {
            Args: {
              p_amount: number
              p_commission?: number
              p_description?: string
              p_initiated_by?: string
              p_phone_number?: string
              p_plan_id?: string
              p_reference?: string
              p_source?: string
              p_user_id: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_amount: number
              p_description?: string
              p_idempotency_key?: string
              p_initiated_by?: string
              p_reference: string
              p_user_id: string
            }
            Returns: string
          }
      expire_streaming_subscriptions: { Args: never; Returns: undefined }
      generate_business_slug: { Args: { name: string }; Returns: string }
      generate_topup_reference: { Args: never; Returns: string }
      generate_transaction_description: {
        Args: {
          p_amount: number
          p_phone_number?: string
          p_reference?: string
          p_refund_reason?: string
          p_type: string
        }
        Returns: string
      }
      get_admin_by_slug: { Args: { p_slug: string }; Returns: Json }
      get_agent_leaderboard: {
        Args: { p_admin_id?: string; p_limit?: number; p_period?: string }
        Returns: Json
      }
      get_commission_summaries: {
        Args: never
        Returns: {
          agent_tx_count: number
          storefront_tx_count: number
          total_agent_commission: number
          total_storefront_commission: number
          user_id: string
        }[]
      }
      get_effective_mtn_price: {
        Args: { p_plan_id: string; p_pricing_tier: string }
        Returns: number
      }
      get_or_create_idempotency_response: {
        Args: {
          p_admin_id: string
          p_idempotency_key: string
          p_request_hash: string
          p_response_body?: Json
          p_status_code?: number
        }
        Returns: Json
      }
      get_order_status_counts: {
        Args: { p_date_from?: string; p_date_to?: string }
        Returns: {
          count: number
          status: string
        }[]
      }
      get_platform_super_admin_id: { Args: never; Returns: string }
      resolve_login_email_by_phone: {
        Args: { p_phone: string }
        Returns: Json
      }
      get_profile_by_phone: {
        Args: { p_phone: string }
        Returns: {
          email: string
          full_name: string
          id: string
        }[]
      }
      get_public_store_info: {
        Args: { p_store_username: string }
        Returns: {
          id: string
          store_accent_color: string
          store_banner_url: string
          store_description: string
          store_is_active: boolean
          store_logo_url: string
          store_name: string
          store_primary_color: string
          store_support_whatsapp: string
          store_theme_preset: string
        }[]
      }
      get_public_storefront_profile: {
        Args: { p_username: string }
        Returns: {
          business_name: string
          id: string
          store_accent_color: string
          store_banner_url: string
          store_description: string
          store_is_active: boolean
          store_logo_url: string
          store_name: string
          store_primary_color: string
          store_support_whatsapp: string
          store_theme_preset: string
          store_username: string
          whatsapp_community_link: string
        }[]
      }
      get_referral_analytics: { Args: { p_user_id?: string }; Returns: Json }
      get_storefront_afa_pricing: {
        Args: { p_agent_id: string }
        Returns: {
          agent_id: string
          id: string
          is_active: boolean
          price: number
        }[]
      }
      get_storefront_checker_pricing: {
        Args: { p_agent_id: string }
        Returns: {
          bece_price: number
          bece_stock: number
          is_bece_active: boolean
          is_wassce_active: boolean
          wassce_price: number
          wassce_stock: number
        }[]
      }
      get_storefront_order_by_phone: {
        Args: { p_order_id?: string; p_phone: string }
        Returns: {
          agent_id: string
          agent_name: string
          amount: number
          created_at: string
          customer_phone: string
          id: string
          network_name: string
          order_type: string
          payment_reference: string
          plan_id: string
          plan_size: number
          status: string
        }[]
      }
      get_storefront_payment_status: {
        Args: { p_agent_id: string; p_payment_reference: string }
        Returns: {
          created_at: string
          payment_status: string
        }[]
      }
      get_storefront_pricing: {
        Args: { p_agent_id: string }
        Returns: {
          is_active: boolean
          network_id: string
          network_logo_url: string
          network_name: string
          plan_id: string
          price: number
          size_gb: number
        }[]
      }
      get_storefront_product_pricing: {
        Args: { p_agent_id: string; p_plan_id: string }
        Returns: {
          is_active: boolean
          price: number
        }[]
      }
      get_storefront_stock: {
        Args: { p_agent_id: string }
        Returns: {
          is_out_of_stock: boolean
          network_id: string
        }[]
      }
      get_user_parent_id: { Args: { _user_id: string }; Returns: string }
      get_user_plan_price: {
        Args: { p_plan_id: string; p_user_id: string }
        Returns: number
      }
      get_user_role: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      get_vendor_portal_info: {
        Args: { slug: string }
        Returns: {
          business_favicon_url: string
          business_logo_url: string
          business_name: string
          business_slug: string
          id: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hash_backup_codes: { Args: { p_codes: string[] }; Returns: string[] }
      is_gate_open: { Args: { _gate_key: string }; Returns: boolean }
      is_maintenance_mode: { Args: never; Returns: boolean }
      is_network_super_admin_stock_out: {
        Args: { p_network_id: string; p_pricing_tier?: string }
        Returns: boolean
      }
      is_sunday_pricing_active: { Args: never; Returns: boolean }
      is_super_admin_stock_out: {
        Args: { p_plan_id: string; p_pricing_tier?: string }
        Returns: boolean
      }
      lock_withdrawal_funds: {
        Args: {
          p_amount: number
          p_external_ref: string
          p_fee: number
          p_recipient_phone: string
          p_user_id: string
        }
        Returns: Json
      }
      log_api_usage: {
        Args: {
          p_admin_id: string
          p_api_key_id: string
          p_endpoint: string
          p_error_message?: string
          p_idempotency_key?: string
          p_ip_address?: string
          p_method: string
          p_request_size_bytes?: number
          p_response_time_ms: number
          p_status_code: number
        }
        Returns: undefined
      }
      log_audit_event: {
        Args: {
          _action: string
          _entity_id?: string
          _entity_type: string
          _new_data?: Json
          _old_data?: Json
          _user_id: string
        }
        Returns: string
      }
      mark_2fa_verified: { Args: { _user_id: string }; Returns: undefined }
      process_manual_topup: {
        Args: {
          p_reference_code: string
          p_sender_name: string
          p_transaction_id: string
        }
        Returns: Json
      }
      refresh_agent_leaderboard: { Args: never; Returns: undefined }
      require_recent_2fa: {
        Args: { _max_age_seconds?: number; _user_id: string }
        Returns: undefined
      }
      revoke_admin_api_key: { Args: { _key_id: string }; Returns: undefined }
      revoke_agent_api_key: { Args: { _key_id: string }; Returns: Json }
      secure_purchase: {
        Args: {
          p_description?: string
          p_initiated_by?: string
          p_phone_number: string
          p_plan_id: string
          p_reference?: string
          p_source?: string
          p_user_id: string
        }
        Returns: Json
      }
      super_admin_adjust_commission: {
        Args: {
          _action: string
          _amount: number
          _note?: string
          _reason_code?: string
          _target_user_id: string
        }
        Returns: Json
      }
      super_admin_adjust_wallet: {
        Args: {
          _action: string
          _amount: number
          _note?: string
          _reason_code?: string
          _target_user_id: string
        }
        Returns: Json
      }
      super_admin_complete_instant_topup:
        | { Args: { _topup_id: string }; Returns: Json }
        | {
            Args: { p_admin_id: string; p_transaction_id: string }
            Returns: Json
          }
      super_admin_complete_manual_topup:
        | { Args: { _topup_id: string }; Returns: Json }
        | { Args: { p_admin_id: string; p_topup_id: string }; Returns: Json }
      super_admin_mark_password_reset: {
        Args: { _target_user_id: string }
        Returns: undefined
      }
      super_admin_promote_user: {
        Args: { _target_user_id: string }
        Returns: undefined
      }
      super_admin_set_user_status: {
        Args: { _is_approved: boolean; _target_user_id: string }
        Returns: undefined
      }
      toggle_maintenance_mode: {
        Args: { _enabled: boolean; _message?: string; _scheduled_end?: string }
        Returns: Json
      }
      toggle_operation_gate: {
        Args: {
          _gate_key: string
          _is_enabled: boolean
          _reason?: string
          _scheduled_resume?: string
        }
        Returns: Json
      }
      transfer_funds: {
        Args: {
          from_user_id: string
          to_user_id: string
          transfer_amount: number
          transfer_reference?: string
        }
        Returns: Json
      }
      try_parse_numeric: { Args: { p_text: string }; Returns: number }
      update_admin_api_key_settings: {
        Args: {
          p_allowed_ips?: string[]
          p_key_id: string
          p_test_mode?: boolean
          p_webhook_url?: string
        }
        Returns: undefined
      }
      use_promotion_code: {
        Args: { p_code: string; p_user_id: string }
        Returns: Json
      }
      validate_promotion_code: { Args: { p_code: string }; Returns: Json }
      verify_backup_code: {
        Args: { p_code: string; p_user_id: string }
        Returns: boolean
      }
      verify_transaction_id: {
        Args: {
          p_topup_id: string
          p_transaction_id: string
          p_user_id: string
        }
        Returns: Json
      }
    }
    Enums: {
      app_role: "super_admin" | "admin" | "agent"
      transaction_status:
        | "pending"
        | "completed"
        | "failed"
        | "processing"
        | "initiated"
        | "in_progress"
        | "refunded"
        | "cancelled"
        | "on_hold"
      transaction_type:
        | "purchase"
        | "refund"
        | "credit"
        | "debit"
        | "commission"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["super_admin", "admin", "agent"],
      transaction_status: [
        "pending",
        "completed",
        "failed",
        "processing",
        "initiated",
        "in_progress",
        "refunded",
        "cancelled",
        "on_hold",
      ],
      transaction_type: ["purchase", "refund", "credit", "debit", "commission"],
    },
  },
} as const

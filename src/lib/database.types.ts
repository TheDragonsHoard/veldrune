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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          action: string
          admin_email: string | null
          admin_user_id: string | null
          created_at: string
          detail: Json | null
          id: number
          reason: string
          target_id: string
          target_kind: string
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_email?: string | null
          admin_user_id?: string | null
          created_at?: string
          detail?: Json | null
          id?: number
          reason: string
          target_id: string
          target_kind: string
        }
        Update: {
          action?: string
          admin_email?: string | null
          admin_user_id?: string | null
          created_at?: string
          detail?: Json | null
          id?: number
          reason?: string
          target_id?: string
          target_kind?: string
        }
        Relationships: []
      }
      allowance_settings: {
        Row: {
          household_id: string
          money_on: boolean
          rewards_on: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          household_id: string
          money_on?: boolean
          rewards_on?: boolean
          updated_at?: string
        }
        Update: {
          household_id?: string
          money_on?: boolean
          rewards_on?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "allowance_settings_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: true
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      analytics_runs: {
        Row: {
          detail: Json | null
          error: string | null
          finished_at: string | null
          id: number
          job: string
          rows_held: number
          rows_read: number
          rows_written: number
          started_at: string
        }
        ComputedFields: never
        Insert: {
          detail?: Json | null
          error?: string | null
          finished_at?: string | null
          id?: never
          job: string
          rows_held?: number
          rows_read?: number
          rows_written?: number
          started_at?: string
        }
        Update: {
          detail?: Json | null
          error?: string | null
          finished_at?: string | null
          id?: never
          job?: string
          rows_held?: number
          rows_read?: number
          rows_written?: number
          started_at?: string
        }
        Relationships: []
      }
      analytics_settings: {
        Row: {
          drop_percent: number
          drop_window_days: number
          hold_change_percent: number
          hold_window_days: number
          id: boolean
          min_households: number
          observation_months: number | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          drop_percent?: number
          drop_window_days?: number
          hold_change_percent?: number
          hold_window_days?: number
          id?: boolean
          min_households?: number
          observation_months?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          drop_percent?: number
          drop_window_days?: number
          hold_change_percent?: number
          hold_window_days?: number
          id?: boolean
          min_households?: number
          observation_months?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      app_error_triage: {
        Row: {
          group_key: string
          note: string | null
          priority: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          group_key: string
          note?: string | null
          priority?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          group_key?: string
          note?: string | null
          priority?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      app_errors: {
        Row: {
          browser: string | null
          count: number
          fingerprint: string
          first_seen: string
          function_name: string | null
          id: number
          kind: string
          last_seen: string
          message: string
          page: string | null
          release: string | null
          source: string
          stack: string | null
        }
        ComputedFields: never
        Insert: {
          browser?: string | null
          count?: number
          fingerprint: string
          first_seen?: string
          function_name?: string | null
          id?: never
          kind: string
          last_seen?: string
          message: string
          page?: string | null
          release?: string | null
          source?: string
          stack?: string | null
        }
        Update: {
          browser?: string | null
          count?: number
          fingerprint?: string
          first_seen?: string
          function_name?: string | null
          id?: never
          kind?: string
          last_seen?: string
          message?: string
          page?: string | null
          release?: string | null
          source?: string
          stack?: string | null
        }
        Relationships: []
      }
      budget_bill_shares: {
        Row: {
          bill_id: string
          person_id: string
          share_cents: number
        }
        ComputedFields: never
        Insert: {
          bill_id: string
          person_id: string
          share_cents: number
        }
        Update: {
          bill_id?: string
          person_id?: string
          share_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "budget_bill_shares_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "budget_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_bill_shares_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_bills: {
        Row: {
          active: boolean
          amount_cents: number
          category: string
          created_at: string
          created_by: string | null
          due_day: number | null
          due_month: number | null
          due_on: string | null
          frequency: string
          household_id: string
          id: string
          name: string
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount_cents: number
          category?: string
          created_at?: string
          created_by?: string | null
          due_day?: number | null
          due_month?: number | null
          due_on?: string | null
          frequency: string
          household_id: string
          id?: string
          name: string
          notes?: string | null
        }
        Update: {
          active?: boolean
          amount_cents?: number
          category?: string
          created_at?: string
          created_by?: string | null
          due_day?: number | null
          due_month?: number | null
          due_on?: string | null
          frequency?: string
          household_id?: string
          id?: string
          name?: string
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "budget_bills_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_bills_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_charge_shares: {
        Row: {
          charge_id: string
          paid_cents: number
          person_id: string
          share_cents: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          charge_id: string
          paid_cents?: number
          person_id: string
          share_cents?: number
          updated_at?: string
        }
        Update: {
          charge_id?: string
          paid_cents?: number
          person_id?: string
          share_cents?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_charge_shares_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "budget_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_charge_shares_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_charges: {
        Row: {
          amount_cents: number
          bill_id: string | null
          category: string
          created_at: string
          due_on: string
          household_id: string
          id: string
          kind: string
          period: string
          title: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          bill_id?: string | null
          category: string
          created_at?: string
          due_on: string
          household_id: string
          id?: string
          kind: string
          period: string
          title: string
        }
        Update: {
          amount_cents?: number
          bill_id?: string | null
          category?: string
          created_at?: string
          due_on?: string
          household_id?: string
          id?: string
          kind?: string
          period?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_charges_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "budget_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_charges_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_grocery_shares: {
        Row: {
          household_id: string
          percent: number
          person_id: string
        }
        ComputedFields: never
        Insert: {
          household_id: string
          percent: number
          person_id: string
        }
        Update: {
          household_id?: string
          percent?: number
          person_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_grocery_shares_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_grocery_shares_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_reminders: {
        Row: {
          charge_id: string
          person_id: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          charge_id: string
          person_id: string
          sent_at?: string
        }
        Update: {
          charge_id?: string
          person_id?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_reminders_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "budget_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_reminders_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_settings: {
        Row: {
          household_id: string
          reminder_days: number
          started_on: string
          time_zone: string
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          household_id: string
          reminder_days?: number
          started_on?: string
          time_zone?: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          household_id?: string
          reminder_days?: number
          started_on?: string
          time_zone?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_settings_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: true
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_settlements: {
        Row: {
          amount_cents: number
          created_at: string
          from_person: string
          household_id: string
          id: string
          note: string | null
          recorded_by: string | null
          settled_on: string
          to_person: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          from_person: string
          household_id: string
          id?: string
          note?: string | null
          recorded_by?: string | null
          settled_on?: string
          to_person: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          from_person?: string
          household_id?: string
          id?: string
          note?: string | null
          recorded_by?: string | null
          settled_on?: string
          to_person?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_settlements_from_person_fkey"
            columns: ["from_person"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_settlements_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_settlements_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_settlements_to_person_fkey"
            columns: ["to_person"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_connections: {
        Row: {
          connected_at: string
          google_calendar_id: string
          google_email: string
          household_id: string | null
          id: string
          last_synced_at: string | null
          person_id: string
          refresh_token: string
          sync_token: string | null
        }
        ComputedFields: never
        Insert: {
          connected_at?: string
          google_calendar_id?: string
          google_email: string
          household_id?: string | null
          id?: string
          last_synced_at?: string | null
          person_id: string
          refresh_token: string
          sync_token?: string | null
        }
        Update: {
          connected_at?: string
          google_calendar_id?: string
          google_email?: string
          household_id?: string | null
          id?: string
          last_synced_at?: string | null
          person_id?: string
          refresh_token?: string
          sync_token?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calendar_connections_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_connections_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_resync_requests: {
        Row: {
          created_at: string
          done_at: string | null
          household_id: string
          id: number
          requested_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          done_at?: string | null
          household_id: string
          id?: number
          requested_by?: string | null
        }
        Update: {
          created_at?: string
          done_at?: string | null
          household_id?: string
          id?: number
          requested_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calendar_resync_requests_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_sync_runs: {
        Row: {
          created_at: string
          error: string | null
          fn: string | null
          household_id: string
          id: number
          kind: string
          ok: boolean
          person_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          fn?: string | null
          household_id: string
          id?: number
          kind: string
          ok: boolean
          person_id?: string | null
        }
        Update: {
          created_at?: string
          error?: string | null
          fn?: string | null
          household_id?: string
          id?: number
          kind?: string
          ok?: boolean
          person_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calendar_sync_runs_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_sync_runs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      chore_assignments: {
        Row: {
          created_at: string
          definition_id: string
          done_at: string | null
          done_by: string | null
          due_on: string | null
          household_id: string
          id: string
          person_id: string
          schedule_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          definition_id: string
          done_at?: string | null
          done_by?: string | null
          due_on?: string | null
          household_id: string
          id?: string
          person_id: string
          schedule_id: string
          status?: string
        }
        Update: {
          created_at?: string
          definition_id?: string
          done_at?: string | null
          done_by?: string | null
          due_on?: string | null
          household_id?: string
          id?: string
          person_id?: string
          schedule_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "chore_assignments_definition_id_fkey"
            columns: ["definition_id"]
            isOneToOne: false
            referencedRelation: "chore_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chore_assignments_done_by_fkey"
            columns: ["done_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chore_assignments_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chore_assignments_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chore_assignments_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "chore_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      chore_definitions: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          description: string | null
          frequency: string
          household_id: string
          id: string
          minutes: number | null
          month_day: number | null
          points: number
          source_library_id: string | null
          title: string
          weekdays: number[] | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          frequency: string
          household_id: string
          id?: string
          minutes?: number | null
          month_day?: number | null
          points?: number
          source_library_id?: string | null
          title: string
          weekdays?: number[] | null
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          frequency?: string
          household_id?: string
          id?: string
          minutes?: number | null
          month_day?: number | null
          points?: number
          source_library_id?: string | null
          title?: string
          weekdays?: number[] | null
        }
        Relationships: [
          {
            foreignKeyName: "chore_definitions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chore_definitions_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chore_definitions_source_library_id_fkey"
            columns: ["source_library_id"]
            isOneToOne: false
            referencedRelation: "chore_library"
            referencedColumns: ["id"]
          },
        ]
      }
      chore_library: {
        Row: {
          category: string
          frequency: string
          id: string
          minutes: number | null
          month_day: number | null
          name: string
          weekdays: number[] | null
        }
        ComputedFields: never
        Insert: {
          category: string
          frequency: string
          id?: string
          minutes?: number | null
          month_day?: number | null
          name: string
          weekdays?: number[] | null
        }
        Update: {
          category?: string
          frequency?: string
          id?: string
          minutes?: number | null
          month_day?: number | null
          name?: string
          weekdays?: number[] | null
        }
        Relationships: []
      }
      chore_schedules: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          created_by: string | null
          household_id: string
          id: string
          period_end: string
          period_start: string
          status: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          household_id: string
          id?: string
          period_end: string
          period_start: string
          status?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          household_id?: string
          id?: string
          period_end?: string
          period_start?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "chore_schedules_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chore_schedules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chore_schedules_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      chore_view_settings: {
        Row: {
          household_id: string
          notify_done: boolean
          person_id: string
          show_all: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          household_id: string
          notify_done?: boolean
          person_id: string
          show_all?: boolean
          updated_at?: string
        }
        Update: {
          household_id?: string
          notify_done?: boolean
          person_id?: string
          show_all?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chore_view_settings_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chore_view_settings_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      connections: {
        Row: {
          addressee_id: string
          created_at: string
          id: string
          requester_id: string
          responded_at: string | null
          status: Database["public"]["Enums"]["connection_status"]
        }
        ComputedFields: never
        Insert: {
          addressee_id: string
          created_at?: string
          id?: string
          requester_id: string
          responded_at?: string | null
          status?: Database["public"]["Enums"]["connection_status"]
        }
        Update: {
          addressee_id?: string
          created_at?: string
          id?: string
          requester_id?: string
          responded_at?: string | null
          status?: Database["public"]["Enums"]["connection_status"]
        }
        Relationships: [
          {
            foreignKeyName: "connections_addressee_id_fkey"
            columns: ["addressee_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "connections_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_members: {
        Row: {
          conversation_id: string
          joined_at: string
          last_read_at: string
          person_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          joined_at?: string
          last_read_at?: string
          person_id: string
        }
        Update: {
          conversation_id?: string
          joined_at?: string
          last_read_at?: string
          person_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_members_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_members_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_reads: {
        Row: {
          conversation_id: string
          last_read_at: string
          person_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          last_read_at?: string
          person_id: string
        }
        Update: {
          conversation_id?: string
          last_read_at?: string
          person_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_reads_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversation_reads_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          created_by: string
          household_id: string | null
          id: string
          kind: Database["public"]["Enums"]["conversation_kind"]
          title: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          household_id?: string | null
          id?: string
          kind: Database["public"]["Enums"]["conversation_kind"]
          title?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          household_id?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["conversation_kind"]
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_foods: {
        Row: {
          barcode: string | null
          brand: string | null
          calcium_mg: number | null
          carbs_g: number | null
          cholesterol_mg: number | null
          created_at: string
          fat_g: number | null
          fiber_g: number | null
          grams_per_serving: number | null
          id: string
          iron_mg: number | null
          kcal: number | null
          name: string
          person_id: string
          potassium_mg: number | null
          protein_g: number | null
          sat_fat_g: number | null
          serving_amount: number
          serving_unit: string
          sodium_mg: number | null
          sugar_g: number | null
          updated_at: string
          vitamin_a_ug: number | null
          vitamin_c_mg: number | null
          vitamin_d_ug: number | null
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          brand?: string | null
          calcium_mg?: number | null
          carbs_g?: number | null
          cholesterol_mg?: number | null
          created_at?: string
          fat_g?: number | null
          fiber_g?: number | null
          grams_per_serving?: number | null
          id?: string
          iron_mg?: number | null
          kcal?: number | null
          name: string
          person_id: string
          potassium_mg?: number | null
          protein_g?: number | null
          sat_fat_g?: number | null
          serving_amount?: number
          serving_unit?: string
          sodium_mg?: number | null
          sugar_g?: number | null
          updated_at?: string
          vitamin_a_ug?: number | null
          vitamin_c_mg?: number | null
          vitamin_d_ug?: number | null
        }
        Update: {
          barcode?: string | null
          brand?: string | null
          calcium_mg?: number | null
          carbs_g?: number | null
          cholesterol_mg?: number | null
          created_at?: string
          fat_g?: number | null
          fiber_g?: number | null
          grams_per_serving?: number | null
          id?: string
          iron_mg?: number | null
          kcal?: number | null
          name?: string
          person_id?: string
          potassium_mg?: number | null
          protein_g?: number | null
          sat_fat_g?: number | null
          serving_amount?: number
          serving_unit?: string
          sodium_mg?: number | null
          sugar_g?: number | null
          updated_at?: string
          vitamin_a_ug?: number | null
          vitamin_c_mg?: number | null
          vitamin_d_ug?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "custom_foods_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_recipe_ingredients: {
        Row: {
          created_at: string
          custom_food_id: string | null
          fdc_id: number | null
          grams: number
          id: string
          name: string
          per_100g: NonNullable<Json>
          position: number
          recipe_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          custom_food_id?: string | null
          fdc_id?: number | null
          grams: number
          id?: string
          name: string
          per_100g?: NonNullable<Json>
          position?: number
          recipe_id: string
        }
        Update: {
          created_at?: string
          custom_food_id?: string | null
          fdc_id?: number | null
          grams?: number
          id?: string
          name?: string
          per_100g?: NonNullable<Json>
          position?: number
          recipe_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_recipe_ingredients_custom_food_id_fkey"
            columns: ["custom_food_id"]
            isOneToOne: false
            referencedRelation: "custom_foods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "custom_recipe_ingredients_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "custom_recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_recipes: {
        Row: {
          created_at: string
          id: string
          name: string
          notes: string | null
          person_id: string
          servings: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          person_id: string
          servings?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          person_id?: string
          servings?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_recipes_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      data_sources: {
        Row: {
          approved: boolean
          approved_on: string | null
          attribution_text: string | null
          attribution_url: string | null
          caching_max_days: number | null
          created_at: string
          display_rules: string
          key: string
          kind: string
          label: string
          leaves_veldrune: string
          license: string
          license_url: string | null
          notes: string | null
          paid: boolean
          provider: string
          requires_key: boolean
          secret_names: string[]
          updated_at: string
          used_for: string
        }
        ComputedFields: never
        Insert: {
          approved?: boolean
          approved_on?: string | null
          attribution_text?: string | null
          attribution_url?: string | null
          caching_max_days?: number | null
          created_at?: string
          display_rules: string
          key: string
          kind: string
          label: string
          leaves_veldrune: string
          license: string
          license_url?: string | null
          notes?: string | null
          paid?: boolean
          provider: string
          requires_key?: boolean
          secret_names?: string[]
          updated_at?: string
          used_for: string
        }
        Update: {
          approved?: boolean
          approved_on?: string | null
          attribution_text?: string | null
          attribution_url?: string | null
          caching_max_days?: number | null
          created_at?: string
          display_rules?: string
          key?: string
          kind?: string
          label?: string
          leaves_veldrune?: string
          license?: string
          license_url?: string | null
          notes?: string | null
          paid?: boolean
          provider?: string
          requires_key?: boolean
          secret_names?: string[]
          updated_at?: string
          used_for?: string
        }
        Relationships: []
      }
      deal_runs: {
        Row: {
          ad_error: string | null
          ad_items: number
          ad_location_id: string | null
          ad_run_at: string | null
          ad_store_label: string | null
          flipp_error: string | null
          flipp_flyers: number
          flipp_items: number
          flipp_run_at: string | null
          household_id: string
          items_checked: number
          last_error: string | null
          last_run_at: string | null
          sources: string[]
        }
        ComputedFields: never
        Insert: {
          ad_error?: string | null
          ad_items?: number
          ad_location_id?: string | null
          ad_run_at?: string | null
          ad_store_label?: string | null
          flipp_error?: string | null
          flipp_flyers?: number
          flipp_items?: number
          flipp_run_at?: string | null
          household_id: string
          items_checked?: number
          last_error?: string | null
          last_run_at?: string | null
          sources?: string[]
        }
        Update: {
          ad_error?: string | null
          ad_items?: number
          ad_location_id?: string | null
          ad_run_at?: string | null
          ad_store_label?: string | null
          flipp_error?: string | null
          flipp_flyers?: number
          flipp_items?: number
          flipp_run_at?: string | null
          household_id?: string
          items_checked?: number
          last_error?: string | null
          last_run_at?: string | null
          sources?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "deal_runs_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: true
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_settings: {
        Row: {
          household_id: string
          kroger_location_id: string | null
          kroger_store_label: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          household_id: string
          kroger_location_id?: string | null
          kroger_store_label?: string | null
          updated_at?: string
        }
        Update: {
          household_id?: string
          kroger_location_id?: string | null
          kroger_store_label?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_settings_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: true
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_watches: {
        Row: {
          created_at: string
          created_by: string | null
          household_id: string
          id: string
          item_key: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          household_id: string
          id?: string
          item_key: string
          name: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          household_id?: string
          id?: string
          item_key?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_watches_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deal_watches_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      deals: {
        Row: {
          branch_id: string | null
          brand: string | null
          found_at: string
          household_id: string
          id: string
          item_key: string
          item_name: string
          link: string | null
          product_name: string
          reason: string
          regular_cents: number | null
          sale_cents: number
          seen_on: string | null
          size: string | null
          source: string
          store_label: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          brand?: string | null
          found_at?: string
          household_id: string
          id?: string
          item_key: string
          item_name: string
          link?: string | null
          product_name: string
          reason: string
          regular_cents?: number | null
          sale_cents: number
          seen_on?: string | null
          size?: string | null
          source: string
          store_label?: string | null
        }
        Update: {
          branch_id?: string | null
          brand?: string | null
          found_at?: string
          household_id?: string
          id?: string
          item_key?: string
          item_name?: string
          link?: string | null
          product_name?: string
          reason?: string
          regular_cents?: number | null
          sale_cents?: number
          seen_on?: string | null
          size?: string | null
          source?: string
          store_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "deals_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "store_branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      emergency_cards: {
        Row: {
          blood_type: string | null
          communication: string | null
          contacts: NonNullable<Json>
          date_of_birth: string | null
          doctors: NonNullable<Json>
          hospital: string | null
          insurance_group: string | null
          insurance_member_id: string | null
          insurance_provider: string | null
          language: string | null
          medical_notes: string | null
          organ_donor: boolean | null
          person_id: string
          pharmacy: string | null
          pronouns: string | null
          show_conditions: boolean
          show_meds: boolean
          updated_at: string
          updated_by: string | null
          visibility: string
          wishes: string | null
        }
        ComputedFields: never
        Insert: {
          blood_type?: string | null
          communication?: string | null
          contacts?: NonNullable<Json>
          date_of_birth?: string | null
          doctors?: NonNullable<Json>
          hospital?: string | null
          insurance_group?: string | null
          insurance_member_id?: string | null
          insurance_provider?: string | null
          language?: string | null
          medical_notes?: string | null
          organ_donor?: boolean | null
          person_id: string
          pharmacy?: string | null
          pronouns?: string | null
          show_conditions?: boolean
          show_meds?: boolean
          updated_at?: string
          updated_by?: string | null
          visibility?: string
          wishes?: string | null
        }
        Update: {
          blood_type?: string | null
          communication?: string | null
          contacts?: NonNullable<Json>
          date_of_birth?: string | null
          doctors?: NonNullable<Json>
          hospital?: string | null
          insurance_group?: string | null
          insurance_member_id?: string | null
          insurance_provider?: string | null
          language?: string | null
          medical_notes?: string | null
          organ_donor?: boolean | null
          person_id?: string
          pharmacy?: string | null
          pronouns?: string | null
          show_conditions?: boolean
          show_meds?: boolean
          updated_at?: string
          updated_by?: string | null
          visibility?: string
          wishes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "emergency_cards_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "emergency_cards_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          all_day: boolean
          created_at: string
          created_by: string
          ends_at: string | null
          health_person_id: string | null
          household_id: string
          id: string
          scope: Database["public"]["Enums"]["scope_type"]
          scope_ref: string | null
          source: string
          starts_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          all_day?: boolean
          created_at?: string
          created_by: string
          ends_at?: string | null
          health_person_id?: string | null
          household_id: string
          id?: string
          scope?: Database["public"]["Enums"]["scope_type"]
          scope_ref?: string | null
          source?: string
          starts_at: string
          title: string
        }
        Update: {
          all_day?: boolean
          created_at?: string
          created_by?: string
          ends_at?: string | null
          health_person_id?: string | null
          household_id?: string
          id?: string
          scope?: Database["public"]["Enums"]["scope_type"]
          scope_ref?: string | null
          source?: string
          starts_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_health_person_id_fkey"
            columns: ["health_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_request_events: {
        Row: {
          admin_user_id: string | null
          body: string | null
          created_at: string
          id: string
          kind: string
          request_id: string
          status: string | null
        }
        ComputedFields: never
        Insert: {
          admin_user_id?: string | null
          body?: string | null
          created_at?: string
          id?: string
          kind: string
          request_id: string
          status?: string | null
        }
        Update: {
          admin_user_id?: string | null
          body?: string | null
          created_at?: string
          id?: string
          kind?: string
          request_id?: string
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feature_request_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "feature_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_request_votes: {
        Row: {
          created_at: string
          notify: boolean
          request_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          notify?: boolean
          request_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          notify?: boolean
          request_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feature_request_votes_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "feature_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_requests: {
        Row: {
          author_person_id: string | null
          author_user_id: string | null
          category: string
          created_at: string
          description: string
          hidden: boolean
          household_id: string | null
          id: string
          is_public: boolean
          merged_into: string | null
          screenshot_path: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_person_id?: string | null
          author_user_id?: string | null
          category?: string
          created_at?: string
          description: string
          hidden?: boolean
          household_id?: string | null
          id?: string
          is_public?: boolean
          merged_into?: string | null
          screenshot_path?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          author_person_id?: string | null
          author_user_id?: string | null
          category?: string
          created_at?: string
          description?: string
          hidden?: boolean
          household_id?: string | null
          id?: string
          is_public?: boolean
          merged_into?: string | null
          screenshot_path?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "feature_requests_author_person_id_fkey"
            columns: ["author_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feature_requests_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feature_requests_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "feature_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      flipp_flyers: {
        Row: {
          fetched_at: string
          flyer_id: number
          household_id: string
          item_count: number
          merchant: string
          merchant_logo: string | null
          thumbnail: string | null
          valid_from: string | null
          valid_to: string | null
        }
        ComputedFields: never
        Insert: {
          fetched_at?: string
          flyer_id: number
          household_id: string
          item_count?: number
          merchant: string
          merchant_logo?: string | null
          thumbnail?: string | null
          valid_from?: string | null
          valid_to?: string | null
        }
        Update: {
          fetched_at?: string
          flyer_id?: number
          household_id?: string
          item_count?: number
          merchant?: string
          merchant_logo?: string | null
          thumbnail?: string | null
          valid_from?: string | null
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "flipp_flyers_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      flipp_items: {
        Row: {
          brand: string | null
          flyer_id: number
          household_id: string
          image_url: string | null
          item_id: number
          name: string
          price_cents: number
          valid_from: string | null
          valid_to: string | null
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          flyer_id: number
          household_id: string
          image_url?: string | null
          item_id: number
          name: string
          price_cents: number
          valid_from?: string | null
          valid_to?: string | null
        }
        Update: {
          brand?: string | null
          flyer_id?: number
          household_id?: string
          image_url?: string | null
          item_id?: number
          name?: string
          price_cents?: number
          valid_from?: string | null
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "flipp_items_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      flipp_settings: {
        Row: {
          enabled: boolean
          household_id: string
          merchants: string[]
          updated_at: string
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          household_id: string
          merchants?: string[]
          updated_at?: string
          zip?: string | null
        }
        Update: {
          enabled?: boolean
          household_id?: string
          merchants?: string[]
          updated_at?: string
          zip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "flipp_settings_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: true
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      flipp_store_locations: {
        Row: {
          address: string | null
          household_id: string
          location_id: string | null
          location_label: string | null
          merchant: string
          postal_code: string | null
          store_name: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          household_id: string
          location_id?: string | null
          location_label?: string | null
          merchant: string
          postal_code?: string | null
          store_name?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          address?: string | null
          household_id?: string
          location_id?: string | null
          location_label?: string | null
          merchant?: string
          postal_code?: string | null
          store_name?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "flipp_store_locations_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flipp_store_locations_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      flipp_store_requests: {
        Row: {
          created_at: string
          household_id: string
          id: string
          merchant: string
          note: string | null
          requested_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          household_id: string
          id?: string
          merchant: string
          note?: string | null
          requested_by?: string | null
        }
        Update: {
          created_at?: string
          household_id?: string
          id?: string
          merchant?: string
          note?: string | null
          requested_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "flipp_store_requests_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flipp_store_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      flyer_uploads: {
        Row: {
          created_at: string
          household_id: string
          id: string
          lines_read: number
          offers_saved: number
          reader: string
          retail_store_id: string | null
          storage_path: string | null
          store_id: string | null
          store_label: string | null
          uploaded_by: string | null
          valid_from: string | null
          valid_to: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          household_id: string
          id?: string
          lines_read?: number
          offers_saved?: number
          reader?: string
          retail_store_id?: string | null
          storage_path?: string | null
          store_id?: string | null
          store_label?: string | null
          uploaded_by?: string | null
          valid_from?: string | null
          valid_to?: string | null
        }
        Update: {
          created_at?: string
          household_id?: string
          id?: string
          lines_read?: number
          offers_saved?: number
          reader?: string
          retail_store_id?: string | null
          storage_path?: string | null
          store_id?: string | null
          store_label?: string | null
          uploaded_by?: string | null
          valid_from?: string | null
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "flyer_uploads_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flyer_uploads_retail_store_id_fkey"
            columns: ["retail_store_id"]
            isOneToOne: false
            referencedRelation: "retail_stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flyer_uploads_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flyer_uploads_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      food_favorites: {
        Row: {
          created_at: string
          custom_food_id: string | null
          custom_recipe_id: string | null
          default_amount: number
          default_unit: string
          fdc_id: number | null
          id: string
          name: string
          person_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          custom_food_id?: string | null
          custom_recipe_id?: string | null
          default_amount?: number
          default_unit?: string
          fdc_id?: number | null
          id?: string
          name: string
          person_id: string
          source: string
        }
        Update: {
          created_at?: string
          custom_food_id?: string | null
          custom_recipe_id?: string | null
          default_amount?: number
          default_unit?: string
          fdc_id?: number | null
          id?: string
          name?: string
          person_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "food_favorites_custom_food_id_fkey"
            columns: ["custom_food_id"]
            isOneToOne: false
            referencedRelation: "custom_foods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_favorites_custom_recipe_id_fkey"
            columns: ["custom_recipe_id"]
            isOneToOne: false
            referencedRelation: "custom_recipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_favorites_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      food_log_entries: {
        Row: {
          amount: number
          brand: string | null
          calcium_mg: number | null
          carbs_g: number | null
          cholesterol_mg: number | null
          custom_food_id: string | null
          custom_recipe_id: string | null
          day: string
          description: string
          fat_g: number | null
          fdc_id: number | null
          fiber_g: number | null
          grams: number | null
          id: string
          iron_mg: number | null
          kcal: number | null
          logged_at: string
          meal: string
          meal_label: string | null
          person_id: string
          potassium_mg: number | null
          protein_g: number | null
          sat_fat_g: number | null
          sodium_mg: number | null
          source: string
          sugar_g: number | null
          unit: string
          vitamin_a_ug: number | null
          vitamin_c_mg: number | null
          vitamin_d_ug: number | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          brand?: string | null
          calcium_mg?: number | null
          carbs_g?: number | null
          cholesterol_mg?: number | null
          custom_food_id?: string | null
          custom_recipe_id?: string | null
          day: string
          description: string
          fat_g?: number | null
          fdc_id?: number | null
          fiber_g?: number | null
          grams?: number | null
          id?: string
          iron_mg?: number | null
          kcal?: number | null
          logged_at?: string
          meal?: string
          meal_label?: string | null
          person_id: string
          potassium_mg?: number | null
          protein_g?: number | null
          sat_fat_g?: number | null
          sodium_mg?: number | null
          source: string
          sugar_g?: number | null
          unit: string
          vitamin_a_ug?: number | null
          vitamin_c_mg?: number | null
          vitamin_d_ug?: number | null
        }
        Update: {
          amount?: number
          brand?: string | null
          calcium_mg?: number | null
          carbs_g?: number | null
          cholesterol_mg?: number | null
          custom_food_id?: string | null
          custom_recipe_id?: string | null
          day?: string
          description?: string
          fat_g?: number | null
          fdc_id?: number | null
          fiber_g?: number | null
          grams?: number | null
          id?: string
          iron_mg?: number | null
          kcal?: number | null
          logged_at?: string
          meal?: string
          meal_label?: string | null
          person_id?: string
          potassium_mg?: number | null
          protein_g?: number | null
          sat_fat_g?: number | null
          sodium_mg?: number | null
          source?: string
          sugar_g?: number | null
          unit?: string
          vitamin_a_ug?: number | null
          vitamin_c_mg?: number | null
          vitamin_d_ug?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "food_log_entries_custom_food_id_fkey"
            columns: ["custom_food_id"]
            isOneToOne: false
            referencedRelation: "custom_foods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_log_entries_custom_recipe_id_fkey"
            columns: ["custom_recipe_id"]
            isOneToOne: false
            referencedRelation: "custom_recipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "food_log_entries_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      food_search_cache: {
        Row: {
          body: NonNullable<Json>
          cache_key: string
          fetched_at: string
        }
        ComputedFields: never
        Insert: {
          body: NonNullable<Json>
          cache_key: string
          fetched_at?: string
        }
        Update: {
          body?: NonNullable<Json>
          cache_key?: string
          fetched_at?: string
        }
        Relationships: []
      }
      garden_alerts: {
        Row: {
          alert_key: string
          created_at: string
          household_id: string
          kind: string
        }
        ComputedFields: never
        Insert: {
          alert_key: string
          created_at?: string
          household_id: string
          kind: string
        }
        Update: {
          alert_key?: string
          created_at?: string
          household_id?: string
          kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "garden_alerts_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      garden_beds: {
        Row: {
          created_at: string
          household_id: string
          id: string
          name: string
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          household_id: string
          id?: string
          name: string
          notes?: string | null
        }
        Update: {
          created_at?: string
          household_id?: string
          id?: string
          name?: string
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "garden_beds_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      garden_crops: {
        Row: {
          added_by: string | null
          created_at: string
          crop_key: string
          household_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          crop_key: string
          household_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          crop_key?: string
          household_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "garden_crops_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "garden_crops_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      garden_plantings: {
        Row: {
          bed_id: string | null
          created_at: string
          created_by: string | null
          crop_key: string
          harvest_from: string | null
          harvest_to: string | null
          harvested_on: string | null
          household_id: string
          id: string
          method: string
          notes: string | null
          planted_on: string
          quantity: string | null
          status: string
          updated_at: string
          variety: string | null
        }
        ComputedFields: never
        Insert: {
          bed_id?: string | null
          created_at?: string
          created_by?: string | null
          crop_key: string
          harvest_from?: string | null
          harvest_to?: string | null
          harvested_on?: string | null
          household_id: string
          id?: string
          method: string
          notes?: string | null
          planted_on: string
          quantity?: string | null
          status?: string
          updated_at?: string
          variety?: string | null
        }
        Update: {
          bed_id?: string | null
          created_at?: string
          created_by?: string | null
          crop_key?: string
          harvest_from?: string | null
          harvest_to?: string | null
          harvested_on?: string | null
          household_id?: string
          id?: string
          method?: string
          notes?: string | null
          planted_on?: string
          quantity?: string | null
          status?: string
          updated_at?: string
          variety?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "garden_plantings_bed_id_fkey"
            columns: ["bed_id"]
            isOneToOne: false
            referencedRelation: "garden_beds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "garden_plantings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "garden_plantings_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      garden_settings: {
        Row: {
          first_frost: string | null
          frost_estimated: boolean
          household_id: string
          last_frost: string | null
          lat: number | null
          lon: number | null
          place_label: string | null
          radius_miles: number
          updated_at: string
          zip: string
          zone: string | null
        }
        ComputedFields: never
        Insert: {
          first_frost?: string | null
          frost_estimated?: boolean
          household_id: string
          last_frost?: string | null
          lat?: number | null
          lon?: number | null
          place_label?: string | null
          radius_miles?: number
          updated_at?: string
          zip: string
          zone?: string | null
        }
        Update: {
          first_frost?: string | null
          frost_estimated?: boolean
          household_id?: string
          last_frost?: string | null
          lat?: number | null
          lon?: number | null
          place_label?: string | null
          radius_miles?: number
          updated_at?: string
          zip?: string
          zone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "garden_settings_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: true
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      garden_varieties: {
        Row: {
          created_at: string
          created_by: string | null
          crop_key: string
          days: number | null
          household_id: string
          id: string
          name: string
          notes: string | null
          wikidata_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          crop_key: string
          days?: number | null
          household_id: string
          id?: string
          name: string
          notes?: string | null
          wikidata_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          crop_key?: string
          days?: number | null
          household_id?: string
          id?: string
          name?: string
          notes?: string | null
          wikidata_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "garden_varieties_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "garden_varieties_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      gymfit_cache: {
        Row: {
          body: NonNullable<Json>
          cache_key: string
          fetched_at: string
        }
        ComputedFields: never
        Insert: {
          body: NonNullable<Json>
          cache_key: string
          fetched_at?: string
        }
        Update: {
          body?: NonNullable<Json>
          cache_key?: string
          fetched_at?: string
        }
        Relationships: []
      }
      health_appointment_reminders: {
        Row: {
          event_id: string
          person_id: string
          reminder_kind: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          person_id: string
          reminder_kind?: string
          sent_at?: string
        }
        Update: {
          event_id?: string
          person_id?: string
          reminder_kind?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "health_appointment_reminders_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "health_appointment_reminders_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      health_goals: {
        Row: {
          completed_at: string | null
          created_at: string
          current_value: number | null
          id: string
          kind: string
          notes: string | null
          person_id: string
          start_value: number | null
          status: string
          target_date: string | null
          target_unit: string | null
          target_value: number | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          current_value?: number | null
          id?: string
          kind?: string
          notes?: string | null
          person_id: string
          start_value?: number | null
          status?: string
          target_date?: string | null
          target_unit?: string | null
          target_value?: number | null
          title: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          current_value?: number | null
          id?: string
          kind?: string
          notes?: string | null
          person_id?: string
          start_value?: number | null
          status?: string
          target_date?: string | null
          target_unit?: string | null
          target_value?: number | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "health_goals_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      health_journal: {
        Row: {
          created_at: string
          created_by: string
          details: string | null
          event_id: string | null
          household_id: string
          id: string
          kind: string
          medication_id: string | null
          occurred_on: string
          person_id: string
          resolved_at: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          details?: string | null
          event_id?: string | null
          household_id: string
          id?: string
          kind: string
          medication_id?: string | null
          occurred_on?: string
          person_id: string
          resolved_at?: string | null
          title: string
        }
        Update: {
          created_at?: string
          created_by?: string
          details?: string | null
          event_id?: string | null
          household_id?: string
          id?: string
          kind?: string
          medication_id?: string | null
          occurred_on?: string
          person_id?: string
          resolved_at?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "health_journal_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "health_journal_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "health_journal_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "health_journal_medication_id_fkey"
            columns: ["medication_id"]
            isOneToOne: false
            referencedRelation: "medications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "health_journal_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      health_measurements: {
        Row: {
          body_fat_pct: number | null
          created_at: string
          day: string
          id: string
          notes: string | null
          person_id: string
          resting_hr: number | null
          waist_cm: number | null
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          body_fat_pct?: number | null
          created_at?: string
          day: string
          id?: string
          notes?: string | null
          person_id: string
          resting_hr?: number | null
          waist_cm?: number | null
          weight_kg?: number | null
        }
        Update: {
          body_fat_pct?: number | null
          created_at?: string
          day?: string
          id?: string
          notes?: string | null
          person_id?: string
          resting_hr?: number | null
          waist_cm?: number | null
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "health_measurements_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      health_nudge_settings: {
        Row: {
          morning_nudge: boolean
          person_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          morning_nudge?: boolean
          person_id: string
          updated_at?: string
        }
        Update: {
          morning_nudge?: boolean
          person_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "health_nudge_settings_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      health_settings: {
        Row: {
          disclaimer_ack_at: string | null
          person_id: string
          share_goals: boolean
          target_calories: number | null
          target_carbs_g: number | null
          target_fat_g: number | null
          target_fiber_g: number | null
          target_protein_g: number | null
          target_sodium_mg: number | null
          target_water_ml: number | null
          targets_hidden: boolean
          targets_source: string
          unit_system: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          disclaimer_ack_at?: string | null
          person_id: string
          share_goals?: boolean
          target_calories?: number | null
          target_carbs_g?: number | null
          target_fat_g?: number | null
          target_fiber_g?: number | null
          target_protein_g?: number | null
          target_sodium_mg?: number | null
          target_water_ml?: number | null
          targets_hidden?: boolean
          targets_source?: string
          unit_system?: string
          updated_at?: string
        }
        Update: {
          disclaimer_ack_at?: string | null
          person_id?: string
          share_goals?: boolean
          target_calories?: number | null
          target_carbs_g?: number | null
          target_fat_g?: number | null
          target_fiber_g?: number | null
          target_protein_g?: number | null
          target_sodium_mg?: number | null
          target_water_ml?: number | null
          targets_hidden?: boolean
          targets_source?: string
          unit_system?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "health_settings_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      home_task_log: {
        Row: {
          cost_cents: number | null
          created_at: string
          done_by: string | null
          done_on: string
          household_id: string
          id: string
          note: string | null
          one_off_chore_id: string | null
          prev_due: string
          prev_reminded: string | null
          task_id: string
        }
        ComputedFields: never
        Insert: {
          cost_cents?: number | null
          created_at?: string
          done_by?: string | null
          done_on: string
          household_id: string
          id?: string
          note?: string | null
          one_off_chore_id?: string | null
          prev_due: string
          prev_reminded?: string | null
          task_id: string
        }
        Update: {
          cost_cents?: number | null
          created_at?: string
          done_by?: string | null
          done_on?: string
          household_id?: string
          id?: string
          note?: string | null
          one_off_chore_id?: string | null
          prev_due?: string
          prev_reminded?: string | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_task_log_done_by_fkey"
            columns: ["done_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_task_log_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_task_log_one_off_chore_id_fkey"
            columns: ["one_off_chore_id"]
            isOneToOne: false
            referencedRelation: "one_off_chores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_task_log_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "home_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      home_tasks: {
        Row: {
          active: boolean
          assigned_to: string | null
          category: string
          created_at: string
          created_by: string | null
          every_months: number
          household_id: string
          id: string
          last_done_on: string | null
          lead_days: number
          library_key: string | null
          minutes: number | null
          next_due: string
          notes: string | null
          open_chore_id: string | null
          points: number
          reminded_for: string | null
          repeat_from: string
          title: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          assigned_to?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          every_months: number
          household_id: string
          id?: string
          last_done_on?: string | null
          lead_days?: number
          library_key?: string | null
          minutes?: number | null
          next_due: string
          notes?: string | null
          open_chore_id?: string | null
          points?: number
          reminded_for?: string | null
          repeat_from?: string
          title: string
        }
        Update: {
          active?: boolean
          assigned_to?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          every_months?: number
          household_id?: string
          id?: string
          last_done_on?: string | null
          lead_days?: number
          library_key?: string | null
          minutes?: number | null
          next_due?: string
          notes?: string | null
          open_chore_id?: string | null
          points?: number
          reminded_for?: string | null
          repeat_from?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "home_tasks_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_tasks_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "home_tasks_open_chore_id_fkey"
            columns: ["open_chore_id"]
            isOneToOne: false
            referencedRelation: "one_off_chores"
            referencedColumns: ["id"]
          },
        ]
      }
      household_activity_weeks: {
        Row: {
          household_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          household_id: string
          week_start: string
        }
        Update: {
          household_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_activity_weeks_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      household_goal_members: {
        Row: {
          goal_id: string
          joined_at: string
          person_id: string
        }
        ComputedFields: never
        Insert: {
          goal_id: string
          joined_at?: string
          person_id: string
        }
        Update: {
          goal_id?: string
          joined_at?: string
          person_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_goal_members_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "household_goals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "household_goal_members_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      household_goals: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          household_id: string
          id: string
          target_date: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          household_id: string
          id?: string
          target_date?: string | null
          title: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          household_id?: string
          id?: string
          target_date?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_goals_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "household_goals_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      household_invitations: {
        Row: {
          created_at: string
          email: string
          expires_at: string
          household_id: string
          id: string
          invited_by: string | null
          responded_at: string | null
          role_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          expires_at: string
          household_id: string
          id?: string
          invited_by?: string | null
          responded_at?: string | null
          role_id: string
          status?: string
        }
        Update: {
          created_at?: string
          email?: string
          expires_at?: string
          household_id?: string
          id?: string
          invited_by?: string | null
          responded_at?: string | null
          role_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_invitations_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "household_invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "household_invitations_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "household_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      household_roles: {
        Row: {
          created_at: string
          created_by: string | null
          household_id: string
          id: string
          is_system: boolean
          name: string
          permissions: string[]
          system_key: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          household_id: string
          id?: string
          is_system?: boolean
          name: string
          permissions?: string[]
          system_key?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          household_id?: string
          id?: string
          is_system?: boolean
          name?: string
          permissions?: string[]
          system_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "household_roles_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "household_roles_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      households: {
        Row: {
          archived_at: string | null
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      houseplant_care: {
        Row: {
          active: boolean
          assigned_to: string | null
          created_at: string
          every_days: number
          household_id: string
          id: string
          kind: string
          label: string | null
          next_due: string
          notes: string | null
          plant_id: string
          winter_slower: boolean
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          assigned_to?: string | null
          created_at?: string
          every_days: number
          household_id: string
          id?: string
          kind: string
          label?: string | null
          next_due: string
          notes?: string | null
          plant_id: string
          winter_slower?: boolean
        }
        Update: {
          active?: boolean
          assigned_to?: string | null
          created_at?: string
          every_days?: number
          household_id?: string
          id?: string
          kind?: string
          label?: string | null
          next_due?: string
          notes?: string | null
          plant_id?: string
          winter_slower?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "houseplant_care_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "houseplant_care_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "houseplant_care_plant_id_fkey"
            columns: ["plant_id"]
            isOneToOne: false
            referencedRelation: "houseplants"
            referencedColumns: ["id"]
          },
        ]
      }
      houseplant_log: {
        Row: {
          care_id: string | null
          created_at: string
          done_by: string | null
          done_on: string
          household_id: string
          id: string
          kind: string
          note: string | null
          plant_id: string
          prev_due: string | null
        }
        ComputedFields: never
        Insert: {
          care_id?: string | null
          created_at?: string
          done_by?: string | null
          done_on: string
          household_id: string
          id?: string
          kind: string
          note?: string | null
          plant_id: string
          prev_due?: string | null
        }
        Update: {
          care_id?: string | null
          created_at?: string
          done_by?: string | null
          done_on?: string
          household_id?: string
          id?: string
          kind?: string
          note?: string | null
          plant_id?: string
          prev_due?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "houseplant_log_care_id_fkey"
            columns: ["care_id"]
            isOneToOne: false
            referencedRelation: "houseplant_care"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "houseplant_log_done_by_fkey"
            columns: ["done_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "houseplant_log_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "houseplant_log_plant_id_fkey"
            columns: ["plant_id"]
            isOneToOne: false
            referencedRelation: "houseplants"
            referencedColumns: ["id"]
          },
        ]
      }
      houseplant_photos: {
        Row: {
          caption: string | null
          created_at: string
          created_by: string | null
          household_id: string
          id: string
          plant_id: string
          storage_path: string
          taken_on: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          created_by?: string | null
          household_id: string
          id?: string
          plant_id: string
          storage_path: string
          taken_on?: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          created_by?: string | null
          household_id?: string
          id?: string
          plant_id?: string
          storage_path?: string
          taken_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "houseplant_photos_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "houseplant_photos_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "houseplant_photos_plant_id_fkey"
            columns: ["plant_id"]
            isOneToOne: false
            referencedRelation: "houseplants"
            referencedColumns: ["id"]
          },
        ]
      }
      houseplant_reminders: {
        Row: {
          day: string
          person_id: string
        }
        ComputedFields: never
        Insert: {
          day: string
          person_id: string
        }
        Update: {
          day?: string
          person_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "houseplant_reminders_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      houseplants: {
        Row: {
          acquired_on: string | null
          authorship: string | null
          care_key: string | null
          classification: NonNullable<Json>
          common_name: string | null
          cover_photo_id: string | null
          created_at: string
          created_by: string | null
          cultivar: string | null
          gbif_key: number | null
          household_id: string
          id: string
          inat_id: number | null
          light_spot: string | null
          nickname: string | null
          notes: string | null
          photo_credit: string | null
          photo_url: string | null
          pot: string | null
          rank: string | null
          room: string | null
          scientific_name: string
          status: string
        }
        ComputedFields: never
        Insert: {
          acquired_on?: string | null
          authorship?: string | null
          care_key?: string | null
          classification?: NonNullable<Json>
          common_name?: string | null
          cover_photo_id?: string | null
          created_at?: string
          created_by?: string | null
          cultivar?: string | null
          gbif_key?: number | null
          household_id: string
          id?: string
          inat_id?: number | null
          light_spot?: string | null
          nickname?: string | null
          notes?: string | null
          photo_credit?: string | null
          photo_url?: string | null
          pot?: string | null
          rank?: string | null
          room?: string | null
          scientific_name: string
          status?: string
        }
        Update: {
          acquired_on?: string | null
          authorship?: string | null
          care_key?: string | null
          classification?: NonNullable<Json>
          common_name?: string | null
          cover_photo_id?: string | null
          created_at?: string
          created_by?: string | null
          cultivar?: string | null
          gbif_key?: number | null
          household_id?: string
          id?: string
          inat_id?: number | null
          light_spot?: string | null
          nickname?: string | null
          notes?: string | null
          photo_credit?: string | null
          photo_url?: string | null
          pot?: string | null
          rank?: string | null
          room?: string | null
          scientific_name?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "houseplants_cover_photo_id_fkey"
            columns: ["cover_photo_id"]
            isOneToOne: false
            referencedRelation: "houseplant_photos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "houseplants_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "houseplants_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      issue_events: {
        Row: {
          admin_user_id: string | null
          body: string | null
          created_at: string
          delivery: string | null
          delivery_at: string | null
          delivery_error: string | null
          delivery_id: string | null
          id: string
          issue_id: string
          kind: string
          status: string | null
        }
        ComputedFields: never
        Insert: {
          admin_user_id?: string | null
          body?: string | null
          created_at?: string
          delivery?: string | null
          delivery_at?: string | null
          delivery_error?: string | null
          delivery_id?: string | null
          id?: string
          issue_id: string
          kind: string
          status?: string | null
        }
        Update: {
          admin_user_id?: string | null
          body?: string | null
          created_at?: string
          delivery?: string | null
          delivery_at?: string | null
          delivery_error?: string | null
          delivery_id?: string | null
          id?: string
          issue_id?: string
          kind?: string
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "issue_events_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "issues"
            referencedColumns: ["id"]
          },
        ]
      }
      issues: {
        Row: {
          admins_notified_at: string | null
          category: string
          created_at: string
          description: string
          household_id: string | null
          id: string
          reporter_person_id: string
          reporter_user_id: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admins_notified_at?: string | null
          category?: string
          created_at?: string
          description: string
          household_id?: string | null
          id?: string
          reporter_person_id: string
          reporter_user_id?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          admins_notified_at?: string | null
          category?: string
          created_at?: string
          description?: string
          household_id?: string | null
          id?: string
          reporter_person_id?: string
          reporter_user_id?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "issues_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "issues_reporter_person_id_fkey"
            columns: ["reporter_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      item_categories: {
        Row: {
          department: string
          word: string
        }
        ComputedFields: never
        Insert: {
          department: string
          word: string
        }
        Update: {
          department?: string
          word?: string
        }
        Relationships: []
      }
      list_items: {
        Row: {
          checked_at: string | null
          checked_by: string | null
          created_at: string
          created_by: string
          id: string
          list_id: string
          text: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string | null
          checked_by?: string | null
          created_at?: string
          created_by: string
          id?: string
          list_id: string
          text: string
        }
        Update: {
          checked_at?: string | null
          checked_by?: string | null
          created_at?: string
          created_by?: string
          id?: string
          list_id?: string
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "list_items_checked_by_fkey"
            columns: ["checked_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "list_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "list_items_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "lists"
            referencedColumns: ["id"]
          },
        ]
      }
      lists: {
        Row: {
          created_at: string
          created_by: string
          household_id: string
          id: string
          name: string
          scope: Database["public"]["Enums"]["scope_type"]
          scope_ref: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          household_id: string
          id?: string
          name: string
          scope?: Database["public"]["Enums"]["scope_type"]
          scope_ref?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          household_id?: string
          id?: string
          name?: string
          scope?: Database["public"]["Enums"]["scope_type"]
          scope_ref?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lists_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lists_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_plan: {
        Row: {
          created_at: string
          created_by: string | null
          day: string
          household_id: string
          id: string
          meal: string
          notes: string | null
          recipe_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          day: string
          household_id: string
          id?: string
          meal: string
          notes?: string | null
          recipe_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          day?: string
          household_id?: string
          id?: string
          meal?: string
          notes?: string | null
          recipe_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "meal_plan_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_plan_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_plan_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_slots: {
        Row: {
          household_id: string
          meal: string
          weekdays: number[]
        }
        ComputedFields: never
        Insert: {
          household_id: string
          meal: string
          weekdays?: number[]
        }
        Update: {
          household_id?: string
          meal?: string
          weekdays?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "meal_slots_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      medication_caregivers: {
        Row: {
          added_at: string
          caregiver_id: string
          person_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          caregiver_id: string
          person_id: string
        }
        Update: {
          added_at?: string
          caregiver_id?: string
          person_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "medication_caregivers_caregiver_id_fkey"
            columns: ["caregiver_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "medication_caregivers_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      medication_doses: {
        Row: {
          due_at: string
          id: string
          logged_at: string
          logged_by: string | null
          medication_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          due_at: string
          id?: string
          logged_at?: string
          logged_by?: string | null
          medication_id: string
          status: string
        }
        Update: {
          due_at?: string
          id?: string
          logged_at?: string
          logged_by?: string | null
          medication_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "medication_doses_logged_by_fkey"
            columns: ["logged_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "medication_doses_medication_id_fkey"
            columns: ["medication_id"]
            isOneToOne: false
            referencedRelation: "medications"
            referencedColumns: ["id"]
          },
        ]
      }
      medication_reminders: {
        Row: {
          due_at: string
          kind: string
          medication_id: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          due_at: string
          kind: string
          medication_id: string
          sent_at?: string
        }
        Update: {
          due_at?: string
          kind?: string
          medication_id?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "medication_reminders_medication_id_fkey"
            columns: ["medication_id"]
            isOneToOne: false
            referencedRelation: "medications"
            referencedColumns: ["id"]
          },
        ]
      }
      medications: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          days: number[] | null
          dose: string | null
          ends_on: string | null
          household_id: string
          id: string
          instructions: string | null
          name: string
          person_id: string
          refill_at: number | null
          refill_warned: boolean
          starts_on: string
          supply: number | null
          times: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          days?: number[] | null
          dose?: string | null
          ends_on?: string | null
          household_id: string
          id?: string
          instructions?: string | null
          name: string
          person_id: string
          refill_at?: number | null
          refill_warned?: boolean
          starts_on?: string
          supply?: number | null
          times?: string[]
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          days?: number[] | null
          dose?: string | null
          ends_on?: string | null
          household_id?: string
          id?: string
          instructions?: string | null
          name?: string
          person_id?: string
          refill_at?: number | null
          refill_warned?: boolean
          starts_on?: string
          supply?: number | null
          times?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "medications_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "medications_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "medications_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          ends_on: string | null
          household_id: string
          id: string
          person_id: string
          role_id: string
          starts_on: string
          unit_id: string | null
        }
        ComputedFields: never
        Insert: {
          ends_on?: string | null
          household_id: string
          id?: string
          person_id: string
          role_id: string
          starts_on?: string
          unit_id?: string | null
        }
        Update: {
          ends_on?: string | null
          household_id?: string
          id?: string
          person_id?: string
          role_id?: string
          starts_on?: string
          unit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "memberships_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "household_roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memberships_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      message_attachments: {
        Row: {
          conversation_id: string
          created_at: string
          created_by: string
          file_name: string
          id: string
          message_id: string
          mime_type: string
          size_bytes: number
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          created_by: string
          file_name: string
          id?: string
          message_id: string
          mime_type: string
          size_bytes: number
          storage_path: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          created_by?: string
          file_name?: string
          id?: string
          message_id?: string
          mime_type?: string
          size_bytes?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_attachments_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_attachments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_attachments_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      message_reactions: {
        Row: {
          conversation_id: string
          created_at: string
          emoji: string
          message_id: string
          person_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          emoji: string
          message_id: string
          person_id: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          emoji?: string
          message_id?: string
          person_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_reactions_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_reactions_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_reactions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          edited_at: string | null
          id: string
          pinned_at: string | null
          pinned_by: string | null
          reactions: NonNullable<Json>
          reply_to_id: string | null
          sender_id: string
          shared_detail: string | null
          shared_household_id: string | null
          shared_id: string | null
          shared_kind: string | null
          shared_title: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          edited_at?: string | null
          id?: string
          pinned_at?: string | null
          pinned_by?: string | null
          reactions?: NonNullable<Json>
          reply_to_id?: string | null
          sender_id: string
          shared_detail?: string | null
          shared_household_id?: string | null
          shared_id?: string | null
          shared_kind?: string | null
          shared_title?: string | null
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          pinned_at?: string | null
          pinned_by?: string | null
          reactions?: NonNullable<Json>
          reply_to_id?: string | null
          sender_id?: string
          shared_detail?: string | null
          shared_household_id?: string | null
          shared_id?: string | null
          shared_kind?: string | null
          shared_title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_pinned_by_fkey"
            columns: ["pinned_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_shared_household_id_fkey"
            columns: ["shared_household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          conversation_id: string | null
          created_at: string
          household_id: string | null
          id: string
          issue_id: string | null
          kind: string
          message_count: number
          person_id: string
          pet_id: string | null
          read_at: string | null
          recipe_id: string | null
          title: string
          push_category: string | null
        }
        ComputedFields: "push_category"
        Insert: {
          body?: string | null
          conversation_id?: string | null
          created_at?: string
          household_id?: string | null
          id?: string
          issue_id?: string | null
          kind: string
          message_count?: number
          person_id: string
          pet_id?: string | null
          read_at?: string | null
          recipe_id?: string | null
          title: string
        }
        Update: {
          body?: string | null
          conversation_id?: string | null
          created_at?: string
          household_id?: string | null
          id?: string
          issue_id?: string | null
          kind?: string
          message_count?: number
          person_id?: string
          pet_id?: string | null
          read_at?: string | null
          recipe_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "issues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_pet_id_fkey"
            columns: ["pet_id"]
            isOneToOne: false
            referencedRelation: "pets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      nutrition_matches: {
        Row: {
          chosen_by: string | null
          description: string | null
          fdc_id: number | null
          grams: NonNullable<Json>
          household_id: string
          name_key: string
          per100: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          chosen_by?: string | null
          description?: string | null
          fdc_id?: number | null
          grams?: NonNullable<Json>
          household_id: string
          name_key: string
          per100?: Json | null
          updated_at?: string
        }
        Update: {
          chosen_by?: string | null
          description?: string | null
          fdc_id?: number | null
          grams?: NonNullable<Json>
          household_id?: string
          name_key?: string
          per100?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "nutrition_matches_chosen_by_fkey"
            columns: ["chosen_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nutrition_matches_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      offer_settings: {
        Row: {
          count_in_totals: boolean
          flyer_retention_days: number
          household_id: string
          trend_days: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          count_in_totals?: boolean
          flyer_retention_days?: number
          household_id: string
          trend_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          count_in_totals?: boolean
          flyer_retention_days?: number
          household_id?: string
          trend_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "offer_settings_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: true
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offer_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      offer_source_runs: {
        Row: {
          error: string | null
          finished_at: string | null
          household_id: string | null
          id: number
          offers_found: number
          source: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          finished_at?: string | null
          household_id?: string | null
          id?: never
          offers_found?: number
          source: string
          started_at?: string
        }
        Update: {
          error?: string | null
          finished_at?: string | null
          household_id?: string | null
          id?: never
          offers_found?: number
          source?: string
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "offer_source_runs_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      offers: {
        Row: {
          created_at: string
          created_by: string | null
          ends_on: string | null
          fetched_at: string
          household_id: string | null
          id: string
          item_key: string | null
          price_cents: number
          product_name: string
          retail_location_id: string | null
          retail_store_id: string | null
          source: string
          source_ref: string | null
          starts_on: string | null
          store_label: string | null
          unit: string
          upload_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          ends_on?: string | null
          fetched_at?: string
          household_id?: string | null
          id?: string
          item_key?: never
          price_cents: number
          product_name: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          source: string
          source_ref?: string | null
          starts_on?: string | null
          store_label?: string | null
          unit?: string
          upload_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          ends_on?: string | null
          fetched_at?: string
          household_id?: string | null
          id?: string
          item_key?: never
          price_cents?: number
          product_name?: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          source?: string
          source_ref?: string | null
          starts_on?: string | null
          store_label?: string | null
          unit?: string
          upload_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "offers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_retail_location_id_fkey"
            columns: ["retail_location_id"]
            isOneToOne: false
            referencedRelation: "retail_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_retail_store_id_fkey"
            columns: ["retail_store_id"]
            isOneToOne: false
            referencedRelation: "retail_stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offers_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "flyer_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      one_off_chores: {
        Row: {
          assigned_to: string
          created_at: string
          created_by: string | null
          done_at: string | null
          done_by: string | null
          due_on: string
          home_task_id: string | null
          household_id: string
          id: string
          notes: string | null
          pet_routine_id: string | null
          points: number
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          assigned_to: string
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          done_by?: string | null
          due_on: string
          home_task_id?: string | null
          household_id: string
          id?: string
          notes?: string | null
          pet_routine_id?: string | null
          points?: number
          status?: string
          title: string
        }
        Update: {
          assigned_to?: string
          created_at?: string
          created_by?: string | null
          done_at?: string | null
          done_by?: string | null
          due_on?: string
          home_task_id?: string | null
          household_id?: string
          id?: string
          notes?: string | null
          pet_routine_id?: string | null
          points?: number
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "one_off_chores_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "one_off_chores_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "one_off_chores_done_by_fkey"
            columns: ["done_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "one_off_chores_home_task_id_fkey"
            columns: ["home_task_id"]
            isOneToOne: false
            referencedRelation: "home_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "one_off_chores_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "one_off_chores_pet_routine_id_fkey"
            columns: ["pet_routine_id"]
            isOneToOne: false
            referencedRelation: "pet_routines"
            referencedColumns: ["id"]
          },
        ]
      }
      pantry_barcodes: {
        Row: {
          barcode: string
          brand: string | null
          household_id: string
          image_url: string | null
          location: string | null
          name: string
          quantity: number | null
          store_id: string | null
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barcode: string
          brand?: string | null
          household_id: string
          image_url?: string | null
          location?: string | null
          name: string
          quantity?: number | null
          store_id?: string | null
          unit?: string | null
          updated_at?: string
        }
        Update: {
          barcode?: string
          brand?: string | null
          household_id?: string
          image_url?: string | null
          location?: string | null
          name?: string
          quantity?: number | null
          store_id?: string | null
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pantry_barcodes_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pantry_barcodes_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      pantry_cooks: {
        Row: {
          cooked_at: string
          cooked_by: string | null
          household_id: string
          id: string
          multiplier: number
          recipe_id: string | null
          recipe_title: string
          undone_at: string | null
        }
        ComputedFields: never
        Insert: {
          cooked_at?: string
          cooked_by?: string | null
          household_id: string
          id?: string
          multiplier?: number
          recipe_id?: string | null
          recipe_title: string
          undone_at?: string | null
        }
        Update: {
          cooked_at?: string
          cooked_by?: string | null
          household_id?: string
          id?: string
          multiplier?: number
          recipe_id?: string | null
          recipe_title?: string
          undone_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pantry_cooks_cooked_by_fkey"
            columns: ["cooked_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pantry_cooks_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pantry_cooks_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      pantry_items: {
        Row: {
          added_by: string | null
          barcode: string | null
          brand: string | null
          created_at: string
          expires_on: string | null
          household_id: string
          id: string
          image_url: string | null
          location: string
          low_at: number | null
          name: string
          quantity: number
          store_id: string | null
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          barcode?: string | null
          brand?: string | null
          created_at?: string
          expires_on?: string | null
          household_id: string
          id?: string
          image_url?: string | null
          location?: string
          low_at?: number | null
          name: string
          quantity?: number
          store_id?: string | null
          unit?: string
          updated_at?: string
        }
        Update: {
          added_by?: string | null
          barcode?: string | null
          brand?: string | null
          created_at?: string
          expires_on?: string | null
          household_id?: string
          id?: string
          image_url?: string | null
          location?: string
          low_at?: number | null
          name?: string
          quantity?: number
          store_id?: string | null
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pantry_items_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pantry_items_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pantry_items_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      pantry_usage: {
        Row: {
          amount_used: number
          cook_id: string
          household_id: string
          id: string
          ingredient_name: string
          item_name: string
          pantry_item_id: string | null
          quantity_after: number
          quantity_before: number
          unit: string
        }
        ComputedFields: never
        Insert: {
          amount_used: number
          cook_id: string
          household_id: string
          id?: string
          ingredient_name: string
          item_name: string
          pantry_item_id?: string | null
          quantity_after: number
          quantity_before: number
          unit: string
        }
        Update: {
          amount_used?: number
          cook_id?: string
          household_id?: string
          id?: string
          ingredient_name?: string
          item_name?: string
          pantry_item_id?: string | null
          quantity_after?: number
          quantity_before?: number
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "pantry_usage_cook_id_fkey"
            columns: ["cook_id"]
            isOneToOne: false
            referencedRelation: "pantry_cooks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pantry_usage_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pantry_usage_pantry_item_id_fkey"
            columns: ["pantry_item_id"]
            isOneToOne: false
            referencedRelation: "pantry_items"
            referencedColumns: ["id"]
          },
        ]
      }
      people: {
        Row: {
          created_at: string
          display_name: string
          email_notices: boolean
          handle: string | null
          id: string
          last_active: string | null
          support_digest: boolean
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name: string
          email_notices?: boolean
          handle?: string | null
          id?: string
          last_active?: string | null
          support_digest?: boolean
          user_id?: string | null
        }
        Update: {
          created_at?: string
          display_name?: string
          email_notices?: boolean
          handle?: string | null
          id?: string
          last_active?: string | null
          support_digest?: boolean
          user_id?: string | null
        }
        Relationships: []
      }
      person_appearance: {
        Row: {
          contrast: string
          mode: string
          palette: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contrast?: string
          mode?: string
          palette?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          contrast?: string
          mode?: string
          palette?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      person_diets: {
        Row: {
          allergies: string[]
          avoid: string[]
          diets: string[]
          person_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allergies?: string[]
          avoid?: string[]
          diets?: string[]
          person_id: string
          updated_at?: string
        }
        Update: {
          allergies?: string[]
          avoid?: string[]
          diets?: string[]
          person_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_diets_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      person_health: {
        Row: {
          conditions: string[]
          custom: NonNullable<Json>
          person_id: string
          shared: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          conditions?: string[]
          custom?: NonNullable<Json>
          person_id: string
          shared?: boolean
          updated_at?: string
        }
        Update: {
          conditions?: string[]
          custom?: NonNullable<Json>
          person_id?: string
          shared?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_health_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      person_weather: {
        Row: {
          lat: number | null
          lon: number | null
          mode: string
          updated_at: string
          user_id: string
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          lat?: number | null
          lon?: number | null
          mode?: string
          updated_at?: string
          user_id: string
          zip?: string | null
        }
        Update: {
          lat?: number | null
          lon?: number | null
          mode?: string
          updated_at?: string
          user_id?: string
          zip?: string | null
        }
        Relationships: []
      }
      pet_caregivers: {
        Row: {
          created_at: string
          person_id: string
          pet_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          person_id: string
          pet_id: string
        }
        Update: {
          created_at?: string
          person_id?: string
          pet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pet_caregivers_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pet_caregivers_pet_id_fkey"
            columns: ["pet_id"]
            isOneToOne: false
            referencedRelation: "pets"
            referencedColumns: ["id"]
          },
        ]
      }
      pet_conditions: {
        Row: {
          active: boolean
          created_at: string
          household_id: string
          id: string
          name: string
          notes: string | null
          pet_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          household_id: string
          id?: string
          name: string
          notes?: string | null
          pet_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          household_id?: string
          id?: string
          name?: string
          notes?: string | null
          pet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pet_conditions_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pet_conditions_pet_id_fkey"
            columns: ["pet_id"]
            isOneToOne: false
            referencedRelation: "pets"
            referencedColumns: ["id"]
          },
        ]
      }
      pet_logs: {
        Row: {
          done_at: string
          done_by: string | null
          household_id: string
          id: string
          kind: string
          logged_on: string
          note: string | null
          one_off_chore_id: string | null
          pantry_item_id: string | null
          pantry_used: number | null
          pet_id: string
          routine_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          done_at?: string
          done_by?: string | null
          household_id: string
          id?: string
          kind: string
          logged_on?: string
          note?: string | null
          one_off_chore_id?: string | null
          pantry_item_id?: string | null
          pantry_used?: number | null
          pet_id: string
          routine_id?: string | null
          title: string
        }
        Update: {
          done_at?: string
          done_by?: string | null
          household_id?: string
          id?: string
          kind?: string
          logged_on?: string
          note?: string | null
          one_off_chore_id?: string | null
          pantry_item_id?: string | null
          pantry_used?: number | null
          pet_id?: string
          routine_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "pet_logs_done_by_fkey"
            columns: ["done_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pet_logs_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pet_logs_one_off_chore_id_fkey"
            columns: ["one_off_chore_id"]
            isOneToOne: false
            referencedRelation: "one_off_chores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pet_logs_pantry_item_id_fkey"
            columns: ["pantry_item_id"]
            isOneToOne: false
            referencedRelation: "pantry_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pet_logs_pet_id_fkey"
            columns: ["pet_id"]
            isOneToOne: false
            referencedRelation: "pets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pet_logs_routine_id_fkey"
            columns: ["routine_id"]
            isOneToOne: false
            referencedRelation: "pet_routines"
            referencedColumns: ["id"]
          },
        ]
      }
      pet_medications: {
        Row: {
          active: boolean
          created_at: string
          dose: string | null
          household_id: string
          id: string
          instructions: string | null
          name: string
          pet_id: string
          schedule: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          dose?: string | null
          household_id: string
          id?: string
          instructions?: string | null
          name: string
          pet_id: string
          schedule?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          dose?: string | null
          household_id?: string
          id?: string
          instructions?: string | null
          name?: string
          pet_id?: string
          schedule?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pet_medications_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pet_medications_pet_id_fkey"
            columns: ["pet_id"]
            isOneToOne: false
            referencedRelation: "pets"
            referencedColumns: ["id"]
          },
        ]
      }
      pet_routines: {
        Row: {
          active: boolean
          created_at: string
          detail: string | null
          frequency: string
          household_id: string
          id: string
          kind: string
          pantry_amount: number | null
          pantry_item_id: string | null
          pet_id: string
          sort_order: number
          time_of_day: string
          title: string
          weekdays: number[] | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          detail?: string | null
          frequency?: string
          household_id: string
          id?: string
          kind: string
          pantry_amount?: number | null
          pantry_item_id?: string | null
          pet_id: string
          sort_order?: number
          time_of_day?: string
          title: string
          weekdays?: number[] | null
        }
        Update: {
          active?: boolean
          created_at?: string
          detail?: string | null
          frequency?: string
          household_id?: string
          id?: string
          kind?: string
          pantry_amount?: number | null
          pantry_item_id?: string | null
          pet_id?: string
          sort_order?: number
          time_of_day?: string
          title?: string
          weekdays?: number[] | null
        }
        Relationships: [
          {
            foreignKeyName: "pet_routines_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pet_routines_pantry_item_id_fkey"
            columns: ["pantry_item_id"]
            isOneToOne: false
            referencedRelation: "pantry_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pet_routines_pet_id_fkey"
            columns: ["pet_id"]
            isOneToOne: false
            referencedRelation: "pets"
            referencedColumns: ["id"]
          },
        ]
      }
      pets: {
        Row: {
          created_at: string
          household_id: string
          id: string
          name: string
          notes: string | null
          owner_id: string | null
          species: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          household_id: string
          id?: string
          name: string
          notes?: string | null
          owner_id?: string | null
          species: string
        }
        Update: {
          created_at?: string
          household_id?: string
          id?: string
          name?: string
          notes?: string | null
          owner_id?: string | null
          species?: string
        }
        Relationships: [
          {
            foreignKeyName: "pets_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pets_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_admins: {
        Row: {
          created_at: string
          note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          note?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          note?: string | null
          user_id?: string
        }
        Relationships: []
      }
      points_ledger: {
        Row: {
          amount: number
          chore_assignment_id: string | null
          created_at: string
          created_by: string | null
          household_id: string
          id: string
          kind: string
          note: string | null
          one_off_chore_id: string | null
          person_id: string
          reward_request_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          chore_assignment_id?: string | null
          created_at?: string
          created_by?: string | null
          household_id: string
          id?: string
          kind: string
          note?: string | null
          one_off_chore_id?: string | null
          person_id: string
          reward_request_id?: string | null
        }
        Update: {
          amount?: number
          chore_assignment_id?: string | null
          created_at?: string
          created_by?: string | null
          household_id?: string
          id?: string
          kind?: string
          note?: string | null
          one_off_chore_id?: string | null
          person_id?: string
          reward_request_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "points_ledger_chore_assignment_id_fkey"
            columns: ["chore_assignment_id"]
            isOneToOne: true
            referencedRelation: "chore_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "points_ledger_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "points_ledger_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "points_ledger_one_off_chore_id_fkey"
            columns: ["one_off_chore_id"]
            isOneToOne: true
            referencedRelation: "one_off_chores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "points_ledger_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "points_ledger_reward_request_id_fkey"
            columns: ["reward_request_id"]
            isOneToOne: true
            referencedRelation: "reward_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      price_current: {
        Row: {
          household_id: string | null
          item_key: string
          kind: string
          observation_id: number
          observed_at: string
          observed_on: string
          price_cents: number
          product_name: string
          retail_location_id: string | null
          retail_store_id: string | null
          series_key: string
          source: string
          store_label: string | null
          unit: string
        }
        ComputedFields: never
        Insert: {
          household_id?: string | null
          item_key: string
          kind: string
          observation_id: number
          observed_at: string
          observed_on: string
          price_cents: number
          product_name: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          series_key: string
          source: string
          store_label?: string | null
          unit: string
        }
        Update: {
          household_id?: string | null
          item_key?: string
          kind?: string
          observation_id?: number
          observed_at?: string
          observed_on?: string
          price_cents?: number
          product_name?: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          series_key?: string
          source?: string
          store_label?: string | null
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_current_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      price_history: {
        Row: {
          change_cents: number | null
          change_percent: number | null
          household_id: string | null
          item_key: string
          kind: string
          median_cents: number | null
          observation_id: number
          observed_at: string
          observed_on: string
          previous_cents: number | null
          previous_on: string | null
          price_cents: number
          product_name: string
          real_drop: boolean
          retail_location_id: string | null
          retail_store_id: string | null
          series_key: string
          source: string
          store_label: string | null
          unit: string
        }
        ComputedFields: never
        Insert: {
          change_cents?: number | null
          change_percent?: number | null
          household_id?: string | null
          item_key: string
          kind: string
          median_cents?: number | null
          observation_id: number
          observed_at: string
          observed_on: string
          previous_cents?: number | null
          previous_on?: string | null
          price_cents: number
          product_name: string
          real_drop?: boolean
          retail_location_id?: string | null
          retail_store_id?: string | null
          series_key: string
          source: string
          store_label?: string | null
          unit: string
        }
        Update: {
          change_cents?: number | null
          change_percent?: number | null
          household_id?: string | null
          item_key?: string
          kind?: string
          median_cents?: number | null
          observation_id?: number
          observed_at?: string
          observed_on?: string
          previous_cents?: number | null
          previous_on?: string | null
          price_cents?: number
          product_name?: string
          real_drop?: boolean
          retail_location_id?: string | null
          retail_store_id?: string | null
          series_key?: string
          source?: string
          store_label?: string | null
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_history_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      price_history_dirty: {
        Row: {
          from_on: string
          queued_at: string
          series_key: string
        }
        ComputedFields: never
        Insert: {
          from_on: string
          queued_at?: string
          series_key: string
        }
        Update: {
          from_on?: string
          queued_at?: string
          series_key?: string
        }
        Relationships: []
      }
      price_history_queue: {
        Row: {
          observation_id: number
          observed_on: string
          queued_at: string
        }
        ComputedFields: never
        Insert: {
          observation_id: number
          observed_on: string
          queued_at?: string
        }
        Update: {
          observation_id?: number
          observed_on?: string
          queued_at?: string
        }
        Relationships: []
      }
      price_observations: {
        Row: {
          household_id: string | null
          id: number
          item_key: string
          kind: string
          observed_at: string
          observed_on: string
          offer_id: string | null
          price_cents: number | null
          product_name: string
          purchase_id: string | null
          quality: string
          quality_reason: string | null
          recorded_at: string
          retail_location_id: string | null
          retail_store_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          series_key: string | null
          source: string
          store_label: string | null
          unit: string
          price_history_add: boolean | null
        }
        ComputedFields: "price_history_add"
        Insert: {
          household_id?: string | null
          id?: never
          item_key: string
          kind: string
          observed_at: string
          observed_on: string
          offer_id?: string | null
          price_cents?: number | null
          product_name: string
          purchase_id?: string | null
          quality?: string
          quality_reason?: string | null
          recorded_at?: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          series_key?: never
          source: string
          store_label?: string | null
          unit: string
        }
        Update: {
          household_id?: string | null
          id?: never
          item_key?: string
          kind?: string
          observed_at?: string
          observed_on?: string
          offer_id?: string | null
          price_cents?: number | null
          product_name?: string
          purchase_id?: string | null
          quality?: string
          quality_reason?: string | null
          recorded_at?: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          series_key?: never
          source?: string
          store_label?: string | null
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_observations_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      price_observations_2026_12: {
        Row: {
          household_id: string | null
          id: number
          item_key: string
          kind: string
          observed_at: string
          observed_on: string
          offer_id: string | null
          price_cents: number | null
          product_name: string
          purchase_id: string | null
          quality: string
          quality_reason: string | null
          recorded_at: string
          retail_location_id: string | null
          retail_store_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          series_key: string | null
          source: string
          store_label: string | null
          unit: string
        }
        ComputedFields: never
        Insert: {
          household_id?: string | null
          id?: never
          item_key: string
          kind: string
          observed_at: string
          observed_on: string
          offer_id?: string | null
          price_cents?: number | null
          product_name: string
          purchase_id?: string | null
          quality?: string
          quality_reason?: string | null
          recorded_at?: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          series_key?: never
          source: string
          store_label?: string | null
          unit: string
        }
        Update: {
          household_id?: string | null
          id?: never
          item_key?: string
          kind?: string
          observed_at?: string
          observed_on?: string
          offer_id?: string | null
          price_cents?: number | null
          product_name?: string
          purchase_id?: string | null
          quality?: string
          quality_reason?: string | null
          recorded_at?: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          series_key?: never
          source?: string
          store_label?: string | null
          unit?: string
        }
        Relationships: []
      }
      price_observations_2027_01: {
        Row: {
          household_id: string | null
          id: number
          item_key: string
          kind: string
          observed_at: string
          observed_on: string
          offer_id: string | null
          price_cents: number | null
          product_name: string
          purchase_id: string | null
          quality: string
          quality_reason: string | null
          recorded_at: string
          retail_location_id: string | null
          retail_store_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          series_key: string | null
          source: string
          store_label: string | null
          unit: string
        }
        ComputedFields: never
        Insert: {
          household_id?: string | null
          id?: never
          item_key: string
          kind: string
          observed_at: string
          observed_on: string
          offer_id?: string | null
          price_cents?: number | null
          product_name: string
          purchase_id?: string | null
          quality?: string
          quality_reason?: string | null
          recorded_at?: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          series_key?: never
          source: string
          store_label?: string | null
          unit: string
        }
        Update: {
          household_id?: string | null
          id?: never
          item_key?: string
          kind?: string
          observed_at?: string
          observed_on?: string
          offer_id?: string | null
          price_cents?: number | null
          product_name?: string
          purchase_id?: string | null
          quality?: string
          quality_reason?: string | null
          recorded_at?: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          series_key?: never
          source?: string
          store_label?: string | null
          unit?: string
        }
        Relationships: []
      }
      price_observations_2027_02: {
        Row: {
          household_id: string | null
          id: number
          item_key: string
          kind: string
          observed_at: string
          observed_on: string
          offer_id: string | null
          price_cents: number | null
          product_name: string
          purchase_id: string | null
          quality: string
          quality_reason: string | null
          recorded_at: string
          retail_location_id: string | null
          retail_store_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          series_key: string | null
          source: string
          store_label: string | null
          unit: string
        }
        ComputedFields: never
        Insert: {
          household_id?: string | null
          id?: never
          item_key: string
          kind: string
          observed_at: string
          observed_on: string
          offer_id?: string | null
          price_cents?: number | null
          product_name: string
          purchase_id?: string | null
          quality?: string
          quality_reason?: string | null
          recorded_at?: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          series_key?: never
          source: string
          store_label?: string | null
          unit: string
        }
        Update: {
          household_id?: string | null
          id?: never
          item_key?: string
          kind?: string
          observed_at?: string
          observed_on?: string
          offer_id?: string | null
          price_cents?: number | null
          product_name?: string
          purchase_id?: string | null
          quality?: string
          quality_reason?: string | null
          recorded_at?: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          series_key?: never
          source?: string
          store_label?: string | null
          unit?: string
        }
        Relationships: []
      }
      price_observations_2027_03: {
        Row: {
          household_id: string | null
          id: number
          item_key: string
          kind: string
          observed_at: string
          observed_on: string
          offer_id: string | null
          price_cents: number | null
          product_name: string
          purchase_id: string | null
          quality: string
          quality_reason: string | null
          recorded_at: string
          retail_location_id: string | null
          retail_store_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          series_key: string | null
          source: string
          store_label: string | null
          unit: string
        }
        ComputedFields: never
        Insert: {
          household_id?: string | null
          id?: never
          item_key: string
          kind: string
          observed_at: string
          observed_on: string
          offer_id?: string | null
          price_cents?: number | null
          product_name: string
          purchase_id?: string | null
          quality?: string
          quality_reason?: string | null
          recorded_at?: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          series_key?: never
          source: string
          store_label?: string | null
          unit: string
        }
        Update: {
          household_id?: string | null
          id?: never
          item_key?: string
          kind?: string
          observed_at?: string
          observed_on?: string
          offer_id?: string | null
          price_cents?: number | null
          product_name?: string
          purchase_id?: string | null
          quality?: string
          quality_reason?: string | null
          recorded_at?: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          series_key?: never
          source?: string
          store_label?: string | null
          unit?: string
        }
        Relationships: []
      }
      price_observations_default: {
        Row: {
          household_id: string | null
          id: number
          item_key: string
          kind: string
          observed_at: string
          observed_on: string
          offer_id: string | null
          price_cents: number | null
          product_name: string
          purchase_id: string | null
          quality: string
          quality_reason: string | null
          recorded_at: string
          retail_location_id: string | null
          retail_store_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          series_key: string | null
          source: string
          store_label: string | null
          unit: string
        }
        ComputedFields: never
        Insert: {
          household_id?: string | null
          id?: never
          item_key: string
          kind: string
          observed_at: string
          observed_on: string
          offer_id?: string | null
          price_cents?: number | null
          product_name: string
          purchase_id?: string | null
          quality?: string
          quality_reason?: string | null
          recorded_at?: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          series_key?: never
          source: string
          store_label?: string | null
          unit: string
        }
        Update: {
          household_id?: string | null
          id?: never
          item_key?: string
          kind?: string
          observed_at?: string
          observed_on?: string
          offer_id?: string | null
          price_cents?: number | null
          product_name?: string
          purchase_id?: string | null
          quality?: string
          quality_reason?: string | null
          recorded_at?: string
          retail_location_id?: string | null
          retail_store_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          series_key?: never
          source?: string
          store_label?: string | null
          unit?: string
        }
        Relationships: []
      }
      push_preferences: {
        Row: {
          muted: string[]
          person_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          muted?: string[]
          person_id: string
          updated_at?: string
        }
        Update: {
          muted?: string[]
          person_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_preferences_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          device: string | null
          endpoint: string
          id: string
          last_sent_at: string | null
          p256dh: string
          person_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          device?: string | null
          endpoint: string
          id?: string
          last_sent_at?: string | null
          p256dh: string
          person_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          device?: string | null
          endpoint?: string
          id?: string
          last_sent_at?: string | null
          p256dh?: string
          person_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limits: {
        Row: {
          action: string
          person_id: string
          used: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          action: string
          person_id: string
          used?: number
          window_start: string
        }
        Update: {
          action?: string
          person_id?: string
          used?: number
          window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "rate_limits_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      receipt_items: {
        Row: {
          coupon_cents: number
          id: string
          name: string
          position: number
          price_cents: number
          quantity: string | null
          receipt_id: string
        }
        ComputedFields: never
        Insert: {
          coupon_cents?: number
          id?: string
          name: string
          position: number
          price_cents: number
          quantity?: string | null
          receipt_id: string
        }
        Update: {
          coupon_cents?: number
          id?: string
          name?: string
          position?: number
          price_cents?: number
          quantity?: string | null
          receipt_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "receipt_items_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: false
            referencedRelation: "receipts"
            referencedColumns: ["id"]
          },
        ]
      }
      receipts: {
        Row: {
          created_at: string
          created_by: string | null
          household_id: string
          id: string
          paid_by: string | null
          purchased_on: string
          source: string
          store_id: string | null
          store_name: string | null
          subtotal_cents: number | null
          tax_cents: number
          total_cents: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          household_id: string
          id?: string
          paid_by?: string | null
          purchased_on: string
          source?: string
          store_id?: string | null
          store_name?: string | null
          subtotal_cents?: number | null
          tax_cents?: number
          total_cents: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          household_id?: string
          id?: string
          paid_by?: string | null
          purchased_on?: string
          source?: string
          store_id?: string | null
          store_name?: string | null
          subtotal_cents?: number | null
          tax_cents?: number
          total_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "receipts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receipts_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receipts_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receipts_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_books: {
        Row: {
          created_at: string
          created_by: string | null
          household_id: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          household_id: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          household_id?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_books_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_books_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_comments: {
        Row: {
          body: string
          created_at: string
          edited_at: string | null
          household_id: string
          id: string
          person_id: string
          recipe_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          edited_at?: string | null
          household_id: string
          id?: string
          person_id: string
          recipe_id: string
        }
        Update: {
          body?: string
          created_at?: string
          edited_at?: string | null
          household_id?: string
          id?: string
          person_id?: string
          recipe_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_comments_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_comments_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_comments_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_ingredients: {
        Row: {
          id: string
          name: string
          position: number
          quantity: string | null
          recipe_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          position?: number
          quantity?: string | null
          recipe_id: string
        }
        Update: {
          id?: string
          name?: string
          position?: number
          quantity?: string | null
          recipe_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_ingredients_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      recipe_made_photos: {
        Row: {
          caption: string | null
          created_at: string
          household_id: string
          id: string
          person_id: string
          recipe_id: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          household_id: string
          id?: string
          person_id: string
          recipe_id: string
          storage_path: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          household_id?: string
          id?: string
          person_id?: string
          recipe_id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipe_made_photos_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_made_photos_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipe_made_photos_recipe_id_fkey"
            columns: ["recipe_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
        ]
      }
      recipes: {
        Row: {
          based_on_id: string | null
          book_id: string | null
          cook_minutes: number | null
          course: string | null
          created_at: string
          created_by: string | null
          cuisine: string | null
          description: string | null
          diets: string[]
          household_id: string
          id: string
          instructions: string | null
          photo_path: string | null
          prep_minutes: number | null
          servings: number | null
          source_url: string | null
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          based_on_id?: string | null
          book_id?: string | null
          cook_minutes?: number | null
          course?: string | null
          created_at?: string
          created_by?: string | null
          cuisine?: string | null
          description?: string | null
          diets?: string[]
          household_id: string
          id?: string
          instructions?: string | null
          photo_path?: string | null
          prep_minutes?: number | null
          servings?: number | null
          source_url?: string | null
          status?: string
          title: string
        }
        Update: {
          based_on_id?: string | null
          book_id?: string | null
          cook_minutes?: number | null
          course?: string | null
          created_at?: string
          created_by?: string | null
          cuisine?: string | null
          description?: string | null
          diets?: string[]
          household_id?: string
          id?: string
          instructions?: string | null
          photo_path?: string | null
          prep_minutes?: number | null
          servings?: number | null
          source_url?: string | null
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipes_based_on_id_fkey"
            columns: ["based_on_id"]
            isOneToOne: false
            referencedRelation: "recipes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipes_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "recipe_books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipes_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      retail_locations: {
        Row: {
          address: string | null
          city: string | null
          created_at: string
          id: string
          lat: number | null
          lon: number | null
          postal_code: string | null
          retail_store_id: string
          source: string
          source_id: string | null
          state: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city?: string | null
          created_at?: string
          id?: string
          lat?: number | null
          lon?: number | null
          postal_code?: string | null
          retail_store_id: string
          source: string
          source_id?: string | null
          state?: string | null
        }
        Update: {
          address?: string | null
          city?: string | null
          created_at?: string
          id?: string
          lat?: number | null
          lon?: number | null
          postal_code?: string | null
          retail_store_id?: string
          source?: string
          source_id?: string | null
          state?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "retail_locations_retail_store_id_fkey"
            columns: ["retail_store_id"]
            isOneToOne: false
            referencedRelation: "retail_stores"
            referencedColumns: ["id"]
          },
        ]
      }
      retail_stores: {
        Row: {
          created_at: string
          id: string
          name: string
          name_key: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          name_key?: never
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          name_key?: never
        }
        Relationships: []
      }
      reward_requests: {
        Row: {
          cost: number
          decided_at: string | null
          decided_by: string | null
          household_id: string
          id: string
          person_id: string
          requested_at: string
          requested_by: string | null
          reward_id: string | null
          reward_title: string
          status: string
        }
        ComputedFields: never
        Insert: {
          cost: number
          decided_at?: string | null
          decided_by?: string | null
          household_id: string
          id?: string
          person_id: string
          requested_at?: string
          requested_by?: string | null
          reward_id?: string | null
          reward_title: string
          status?: string
        }
        Update: {
          cost?: number
          decided_at?: string | null
          decided_by?: string | null
          household_id?: string
          id?: string
          person_id?: string
          requested_at?: string
          requested_by?: string | null
          reward_id?: string | null
          reward_title?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "reward_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reward_requests_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reward_requests_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reward_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reward_requests_reward_id_fkey"
            columns: ["reward_id"]
            isOneToOne: false
            referencedRelation: "rewards"
            referencedColumns: ["id"]
          },
        ]
      }
      rewards: {
        Row: {
          active: boolean
          cost: number
          created_at: string
          created_by: string | null
          description: string | null
          household_id: string
          id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          cost: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          household_id: string
          id?: string
          title: string
        }
        Update: {
          active?: boolean
          cost?: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          household_id?: string
          id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "rewards_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rewards_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      rewards_cards: {
        Row: {
          barcode_format: string | null
          barcode_value: string | null
          created_at: string
          expires_on: string | null
          household_id: string
          id: string
          member_number: string | null
          notes: string | null
          owner_id: string
          points: number | null
          points_label: string | null
          program_name: string
          shared: boolean
          store_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barcode_format?: string | null
          barcode_value?: string | null
          created_at?: string
          expires_on?: string | null
          household_id: string
          id?: string
          member_number?: string | null
          notes?: string | null
          owner_id: string
          points?: number | null
          points_label?: string | null
          program_name: string
          shared?: boolean
          store_id?: string | null
          updated_at?: string
        }
        Update: {
          barcode_format?: string | null
          barcode_value?: string | null
          created_at?: string
          expires_on?: string | null
          household_id?: string
          id?: string
          member_number?: string | null
          notes?: string | null
          owner_id?: string
          points?: number | null
          points_label?: string | null
          program_name?: string
          shared?: boolean
          store_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rewards_cards_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rewards_cards_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rewards_cards_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      screen_views: {
        Row: {
          day: string
          screen: string
          views: number
        }
        ComputedFields: never
        Insert: {
          day: string
          screen: string
          views?: number
        }
        Update: {
          day?: string
          screen?: string
          views?: number
        }
        Relationships: []
      }
      setup_dismissals: {
        Row: {
          dismissed_at: string
          household_id: string
          person_id: string
        }
        ComputedFields: never
        Insert: {
          dismissed_at?: string
          household_id: string
          person_id: string
        }
        Update: {
          dismissed_at?: string
          household_id?: string
          person_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "setup_dismissals_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "setup_dismissals_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      shopping_items: {
        Row: {
          added_by: string | null
          checked_at: string | null
          checked_by: string | null
          coupon_cents: number | null
          coupon_expires_on: string | null
          coupon_note: string | null
          created_at: string
          household_id: string
          id: string
          name: string
          notes: string | null
          offer_ends_on: string | null
          offer_id: string | null
          price_cents: number | null
          price_is_estimate: boolean
          quantity: string | null
          restocked_at: string | null
          store_id: string | null
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          checked_at?: string | null
          checked_by?: string | null
          coupon_cents?: number | null
          coupon_expires_on?: string | null
          coupon_note?: string | null
          created_at?: string
          household_id: string
          id?: string
          name: string
          notes?: string | null
          offer_ends_on?: string | null
          offer_id?: string | null
          price_cents?: number | null
          price_is_estimate?: boolean
          quantity?: string | null
          restocked_at?: string | null
          store_id?: string | null
        }
        Update: {
          added_by?: string | null
          checked_at?: string | null
          checked_by?: string | null
          coupon_cents?: number | null
          coupon_expires_on?: string | null
          coupon_note?: string | null
          created_at?: string
          household_id?: string
          id?: string
          name?: string
          notes?: string | null
          offer_ends_on?: string | null
          offer_id?: string | null
          price_cents?: number | null
          price_is_estimate?: boolean
          quantity?: string | null
          restocked_at?: string | null
          store_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shopping_items_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopping_items_checked_by_fkey"
            columns: ["checked_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopping_items_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopping_items_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "offers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopping_items_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      shopping_prices: {
        Row: {
          coupon_cents: number | null
          household_id: string
          id: string
          item_key: string
          item_name: string
          price_cents: number
          quantity: string | null
          receipt_id: string | null
          recorded_at: string
          recorded_by: string | null
          replaced_by_receipt: string | null
          shopping_item_id: string | null
          store_id: string | null
          price_observe_purchase: undefined | null
        }
        ComputedFields: "price_observe_purchase"
        Insert: {
          coupon_cents?: number | null
          household_id: string
          id?: string
          item_key: string
          item_name: string
          price_cents: number
          quantity?: string | null
          receipt_id?: string | null
          recorded_at?: string
          recorded_by?: string | null
          replaced_by_receipt?: string | null
          shopping_item_id?: string | null
          store_id?: string | null
        }
        Update: {
          coupon_cents?: number | null
          household_id?: string
          id?: string
          item_key?: string
          item_name?: string
          price_cents?: number
          quantity?: string | null
          receipt_id?: string | null
          recorded_at?: string
          recorded_by?: string | null
          replaced_by_receipt?: string | null
          shopping_item_id?: string | null
          store_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shopping_prices_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopping_prices_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: false
            referencedRelation: "receipts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopping_prices_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopping_prices_replaced_by_receipt_fkey"
            columns: ["replaced_by_receipt"]
            isOneToOne: false
            referencedRelation: "receipts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shopping_prices_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      store_branches: {
        Row: {
          added_by: string | null
          address: string | null
          city: string | null
          created_at: string
          household_id: string
          id: string
          is_current: boolean
          lat: number | null
          lon: number | null
          name: string
          opening_hours: string | null
          postal_code: string | null
          retail_location_id: string | null
          source: string
          source_id: string | null
          state: string | null
          store_id: string
          retail_location_for: string | null
        }
        ComputedFields: "retail_location_for"
        Insert: {
          added_by?: string | null
          address?: string | null
          city?: string | null
          created_at?: string
          household_id: string
          id?: string
          is_current?: boolean
          lat?: number | null
          lon?: number | null
          name: string
          opening_hours?: string | null
          postal_code?: string | null
          retail_location_id?: string | null
          source: string
          source_id?: string | null
          state?: string | null
          store_id: string
        }
        Update: {
          added_by?: string | null
          address?: string | null
          city?: string | null
          created_at?: string
          household_id?: string
          id?: string
          is_current?: boolean
          lat?: number | null
          lon?: number | null
          name?: string
          opening_hours?: string | null
          postal_code?: string | null
          retail_location_id?: string | null
          source?: string
          source_id?: string | null
          state?: string | null
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_branches_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_branches_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_branches_retail_location_id_fkey"
            columns: ["retail_location_id"]
            isOneToOne: false
            referencedRelation: "retail_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_branches_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      store_directory: {
        Row: {
          area_key: string
          fetched_at: string
          label: string | null
          lat: number
          lon: number
          origin_source: string | null
          places: NonNullable<Json>
          source: string
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          area_key: string
          fetched_at?: string
          label?: string | null
          lat: number
          lon: number
          origin_source?: string | null
          places?: NonNullable<Json>
          source?: string
          zip?: string | null
        }
        Update: {
          area_key?: string
          fetched_at?: string
          label?: string | null
          lat?: number
          lon?: number
          origin_source?: string | null
          places?: NonNullable<Json>
          source?: string
          zip?: string | null
        }
        Relationships: []
      }
      store_source_blocks: {
        Row: {
          blocked_until: string
          reason: string
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_until: string
          reason: string
          source: string
          updated_at?: string
        }
        Update: {
          blocked_until?: string
          reason?: string
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      store_stock: {
        Row: {
          checked_at: string
          household_id: string
          item_key: string
          item_name: string
          location_id: string
          product_name: string | null
          stock_level: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          household_id: string
          item_key: string
          item_name: string
          location_id: string
          product_name?: string | null
          stock_level: string
        }
        Update: {
          checked_at?: string
          household_id?: string
          item_key?: string
          item_name?: string
          location_id?: string
          product_name?: string | null
          stock_level?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_stock_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      store_usage_weekly: {
        Row: {
          counted_at: string
          department: string
          households: number
          purchases: number
          store_key: string
          store_name: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          counted_at?: string
          department: string
          households: number
          purchases: number
          store_key: string
          store_name: string
          week_start: string
        }
        Update: {
          counted_at?: string
          department?: string
          households?: number
          purchases?: number
          store_key?: string
          store_name?: string
          week_start?: string
        }
        Relationships: []
      }
      stores: {
        Row: {
          created_at: string
          created_by: string | null
          following: boolean
          household_id: string
          id: string
          name: string
          retail_store_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          following?: boolean
          household_id: string
          id?: string
          name: string
          retail_store_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          following?: boolean
          household_id?: string
          id?: string
          name?: string
          retail_store_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stores_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stores_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stores_retail_store_id_fkey"
            columns: ["retail_store_id"]
            isOneToOne: false
            referencedRelation: "retail_stores"
            referencedColumns: ["id"]
          },
        ]
      }
      support_broadcasts: {
        Row: {
          admin_user_id: string | null
          audience_household: string | null
          body: string
          created_at: string
          id: string
          recipients: number
          title: string
        }
        ComputedFields: never
        Insert: {
          admin_user_id?: string | null
          audience_household?: string | null
          body: string
          created_at?: string
          id?: string
          recipients?: number
          title: string
        }
        Update: {
          admin_user_id?: string | null
          audience_household?: string | null
          body?: string
          created_at?: string
          id?: string
          recipients?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_broadcasts_audience_household_fkey"
            columns: ["audience_household"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      support_settings: {
        Row: {
          id: boolean
          last_email_at: string | null
          last_email_detail: string | null
          last_email_id: string | null
          last_email_kind: string | null
          last_email_status: string | null
          last_email_to: string | null
          updated_at: string
          updated_by: string | null
          weekly_day: number
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          last_email_at?: string | null
          last_email_detail?: string | null
          last_email_id?: string | null
          last_email_kind?: string | null
          last_email_status?: string | null
          last_email_to?: string | null
          updated_at?: string
          updated_by?: string | null
          weekly_day?: number
        }
        Update: {
          id?: boolean
          last_email_at?: string | null
          last_email_detail?: string | null
          last_email_id?: string | null
          last_email_kind?: string | null
          last_email_status?: string | null
          last_email_to?: string | null
          updated_at?: string
          updated_by?: string | null
          weekly_day?: number
        }
        Relationships: []
      }
      support_templates: {
        Row: {
          body: string
          id: string
          name: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          id?: string
          name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: string
          id?: string
          name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      sync_links: {
        Row: {
          event_id: string
          google_event_id: string
          person_id: string
          remote_updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          event_id: string
          google_event_id: string
          person_id: string
          remote_updated_at?: string | null
        }
        Update: {
          event_id?: string
          google_event_id?: string
          person_id?: string
          remote_updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sync_links_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sync_links_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          household_id: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          household_id: string
          id?: string
          name: string
        }
        Update: {
          household_id?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "units_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_ad_items: {
        Row: {
          brand: string | null
          department: string
          household_id: string
          id: string
          image_url: string | null
          link: string | null
          name: string
          product_id: string
          regular_cents: number
          sale_cents: number
          size: string | null
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          department: string
          household_id: string
          id?: string
          image_url?: string | null
          link?: string | null
          name: string
          product_id: string
          regular_cents: number
          sale_cents: number
          size?: string | null
        }
        Update: {
          brand?: string | null
          department?: string
          household_id?: string
          id?: string
          image_url?: string | null
          link?: string | null
          name?: string
          product_id?: string
          regular_cents?: number
          sale_cents?: number
          size?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "weekly_ad_items_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_digests: {
        Row: {
          household_id: string
          person_id: string
          sent_at: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          household_id: string
          person_id: string
          sent_at?: string
          week_start: string
        }
        Update: {
          household_id?: string
          person_id?: string
          sent_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_digests_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_digests_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_routine_items: {
        Row: {
          day_index: number
          exercise_id: string | null
          exercise_name: string
          id: string
          minutes: number | null
          notes: string | null
          position: number
          reps: number | null
          rest_seconds: number | null
          routine_id: string
          sets: number | null
        }
        ComputedFields: never
        Insert: {
          day_index?: number
          exercise_id?: string | null
          exercise_name: string
          id?: string
          minutes?: number | null
          notes?: string | null
          position?: number
          reps?: number | null
          rest_seconds?: number | null
          routine_id: string
          sets?: number | null
        }
        Update: {
          day_index?: number
          exercise_id?: string | null
          exercise_name?: string
          id?: string
          minutes?: number | null
          notes?: string | null
          position?: number
          reps?: number | null
          rest_seconds?: number | null
          routine_id?: string
          sets?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "workout_routine_items_routine_id_fkey"
            columns: ["routine_id"]
            isOneToOne: false
            referencedRelation: "workout_routines"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_routines: {
        Row: {
          created_at: string
          days_per_week: number
          equipment: string[]
          experience: string | null
          goal_kind: string
          id: string
          minutes: number
          name: string
          person_id: string
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          days_per_week?: number
          equipment?: string[]
          experience?: string | null
          goal_kind?: string
          id?: string
          minutes?: number
          name: string
          person_id: string
          source?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          days_per_week?: number
          equipment?: string[]
          experience?: string | null
          goal_kind?: string
          id?: string
          minutes?: number
          name?: string
          person_id?: string
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workout_routines_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_sessions: {
        Row: {
          created_at: string
          day: string
          felt: string | null
          id: string
          minutes: number | null
          name: string
          notes: string | null
          person_id: string
          routine_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: string
          felt?: string | null
          id?: string
          minutes?: number | null
          name: string
          notes?: string | null
          person_id: string
          routine_id?: string | null
        }
        Update: {
          created_at?: string
          day?: string
          felt?: string | null
          id?: string
          minutes?: number | null
          name?: string
          notes?: string | null
          person_id?: string
          routine_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workout_sessions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workout_sessions_routine_id_fkey"
            columns: ["routine_id"]
            isOneToOne: false
            referencedRelation: "workout_routines"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_sets: {
        Row: {
          distance_m: number | null
          duration_seconds: number | null
          exercise_id: string | null
          exercise_name: string
          id: string
          position: number
          reps: number | null
          session_id: string
          sets: number | null
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          distance_m?: number | null
          duration_seconds?: number | null
          exercise_id?: string | null
          exercise_name: string
          id?: string
          position?: number
          reps?: number | null
          session_id: string
          sets?: number | null
          weight_kg?: number | null
        }
        Update: {
          distance_m?: number | null
          duration_seconds?: number | null
          exercise_id?: string | null
          exercise_name?: string
          id?: string
          position?: number
          reps?: number | null
          session_id?: string
          sets?: number | null
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "workout_sets_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "workout_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      zip_lookups: {
        Row: {
          fetched_at: string
          label: string | null
          lat: number
          lon: number
          zip: string
          zone: string | null
        }
        ComputedFields: never
        Insert: {
          fetched_at?: string
          label?: string | null
          lat: number
          lon: number
          zip: string
          zone?: string | null
        }
        Update: {
          fetched_at?: string
          label?: string | null
          lat?: number
          lon?: number
          zip?: string
          zone?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_chore_from_library: {
        Args: { hid: string; library_id: string }
        Returns: string
      }
      add_default_pets: { Args: { hid: string }; Returns: undefined }
      add_houseplant_note: {
        Args: {
          done_on_input: string
          kind_input: string
          note_input: string
          plant_id_input: string
        }
        Returns: string
      }
      add_made_photo: {
        Args: {
          caption_input: string
          path_input: string
          recipe_id_input: string
        }
        Returns: {
          caption: string | null
          created_at: string
          household_id: string
          id: string
          person_id: string
          recipe_id: string
          storage_path: string
        }
        SetofOptions: {
          from: "*"
          to: "recipe_made_photos"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      add_offer_to_list: {
        Args: {
          household_id_input: string
          offer_id_input: string
          store_id_input?: string
        }
        Returns: string
      }
      add_points: {
        Args: {
          amount_input: number
          hid: string
          kind_input: string
          note_input: string
          person_id_input: string
        }
        Returns: undefined
      }
      add_recipe_comment: {
        Args: { body_input: string; recipe_id_input: string }
        Returns: {
          body: string
          created_at: string
          edited_at: string | null
          household_id: string
          id: string
          person_id: string
          recipe_id: string
        }
        SetofOptions: {
          from: "*"
          to: "recipe_comments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      add_recipe_to_shopping: {
        Args: { recipe_id_input: string; store_id_input: string }
        Returns: {
          added: number
          already_listed: number
          in_pantry: number
          partly_stocked: number
        }[]
      }
      add_store_branch: {
        Args: {
          address_input: string
          city_input: string
          hours_input?: string
          lat_input: number
          lon_input: number
          name_input: string
          postal_code_input: string
          source_id_input: string
          source_input: string
          state_input: string
          store_id_input: string
        }
        Returns: string
      }
      admin_activity_weekly: {
        Args: { p_weeks?: number }
        Returns: {
          active_households: number
          new_households: number
          total_households: number
          total_users: number
          week_start: string
        }[]
      }
      admin_analyst_export: {
        Args: {
          dataset_input: string
          days_input?: number
          reason_input?: string
        }
        Returns: Json
      }
      admin_analytics_runs: {
        Args: { limit_input?: number }
        Returns: {
          detail: Json
          error: string
          finished_at: string
          id: number
          job: string
          rows_held: number
          rows_read: number
          rows_written: number
          started_at: string
        }[]
      }
      admin_analytics_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_audit: {
        Args: { p_limit?: number; p_search?: string }
        Returns: {
          action: string
          admin_email: string
          created_at: string
          detail: Json
          id: number
          reason: string
          target_id: string
          target_kind: string
        }[]
      }
      admin_audit_page: {
        Args: {
          p_before?: number
          p_from?: string
          p_group?: string
          p_limit?: number
          p_search?: string
          p_target?: string
          p_to?: string
        }
        Returns: {
          action: string
          admin_email: string
          created_at: string
          detail: Json
          id: number
          reason: string
          target_id: string
          target_kind: string
        }[]
      }
      admin_broadcast: {
        Args: {
          p_body: string
          p_household: string
          p_reason: string
          p_title: string
        }
        Returns: number
      }
      admin_broadcast_audience: {
        Args: { p_household?: string }
        Returns: number
      }
      admin_calendar: {
        Args: Record<PropertyKey, never>
        Returns: {
          connected_at: string
          failed_24h: number
          google_email: string
          household_id: string
          household_name: string
          last_error: string
          last_error_at: string
          last_error_function: string
          last_synced_at: string
          member_name: string
          resync_asked_at: string
        }[]
      }
      admin_calendar_disconnect: {
        Args: { p_household: string; p_reason: string }
        Returns: undefined
      }
      admin_calendar_resync: {
        Args: { p_household: string; p_reason: string }
        Returns: undefined
      }
      admin_cancel_invitation: {
        Args: { p_invitation: string; p_reason: string }
        Returns: undefined
      }
      admin_clear_request_screenshots: {
        Args: { p_reason: string; p_requests: string[] }
        Returns: number
      }
      admin_close_account: {
        Args: { p_reason: string; p_user: string }
        Returns: Json
      }
      admin_data_sources: {
        Args: Record<PropertyKey, never>
        Returns: {
          approved: boolean
          approved_on: string
          areas_kept: number
          attribution_text: string
          attribution_url: string
          caching_max_days: number
          display_rules: string
          failed_7d: number
          households_7d: number
          households_suppressed: boolean
          key: string
          kind: string
          label: string
          last_error: string
          last_fetched_at: string
          last_finished_at: string
          last_offers_found: number
          last_run_at: string
          leaves_veldrune: string
          license: string
          license_url: string
          notes: string
          offers_current: number
          paid: boolean
          provider: string
          requires_key: boolean
          runs_7d: number
          secret_names: string[]
          used_for: string
        }[]
      }
      admin_data_used: {
        Args: Record<PropertyKey, never>
        Returns: {
          row_count: number
          table_name: string
        }[]
      }
      admin_database_size: { Args: Record<PropertyKey, never>; Returns: number }
      admin_error_triage: {
        Args: {
          p_group: string
          p_note: string
          p_priority: string
          p_reason: string
          p_status: string
        }
        Returns: undefined
      }
      admin_errors: {
        Args: { p_limit?: number; p_search?: string; p_status?: string }
        Returns: {
          first_seen: string
          function_name: string
          group_key: string
          kind: string
          last_seen: string
          message: string
          note: string
          occurrences: number
          page: string
          priority: string
          seen_again: boolean
          source: string
          status: string
          triaged_at: string
          variants: number
        }[]
      }
      admin_expired_request_screenshots: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          screenshot_path: string
        }[]
      }
      admin_export_user: {
        Args: { p_reason: string; p_user: string }
        Returns: Json
      }
      admin_feature_request_events: {
        Args: { p_request: string }
        Returns: {
          body: string
          created_at: string
          id: string
          kind: string
          status: string
        }[]
      }
      admin_feature_request_hide: {
        Args: { p_hidden: boolean; p_reason: string; p_request: string }
        Returns: undefined
      }
      admin_feature_request_merge: {
        Args: { p_from: string; p_into: string; p_reason: string }
        Returns: number
      }
      admin_feature_request_reply: {
        Args: {
          p_body: string
          p_internal: boolean
          p_reason: string
          p_request: string
        }
        Returns: string
      }
      admin_feature_request_status: {
        Args: {
          p_reason: string
          p_reply: string
          p_request: string
          p_status: string
        }
        Returns: number
      }
      admin_feature_requests: {
        Args: { p_limit?: number; p_search?: string; p_status?: string }
        Returns: {
          author_email: string
          category: string
          created_at: string
          description: string
          hidden: boolean
          household_name: string
          id: string
          is_public: boolean
          merged_into: string
          merged_into_title: string
          screenshot_path: string
          status: string
          title: string
          updated_at: string
          votes: number
        }[]
      }
      admin_feature_use: {
        Args: { p_days?: number }
        Returns: {
          feature: string
          households: number
          label: string
          records: number
        }[]
      }
      admin_feature_use_weekly: {
        Args: { p_weeks?: number }
        Returns: {
          feature: string
          households: number
          label: string
          records: number
          week_start: string
        }[]
      }
      admin_google_disconnect: {
        Args: { p_household: string; p_reason: string }
        Returns: number
      }
      admin_growth: {
        Args: { p_days?: number }
        Returns: {
          active_users: number
          bucket_start: string
          new_households: number
          new_users: number
          total_households: number
          total_users: number
        }[]
      }
      admin_health_counts: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_held_prices: {
        Args: { limit_input?: number }
        Returns: {
          observation_id: number
          observed_on: string
          previous_cents: number
          price_cents: number
          product_name: string
          quality_reason: string
          source: string
          store_name: string
          unit: string
        }[]
      }
      admin_household_archive: {
        Args: { p_archived: boolean; p_household: string; p_reason: string }
        Returns: undefined
      }
      admin_household_members: {
        Args: { p_household: string }
        Returns: {
          display_name: string
          email: string
          has_login: boolean
          membership_id: string
          person_id: string
          role_id: string
          role_name: string
          started_on: string
        }[]
      }
      admin_household_rename: {
        Args: { p_household: string; p_name: string; p_reason: string }
        Returns: undefined
      }
      admin_household_roles: {
        Args: { p_household: string }
        Returns: {
          id: string
          name: string
        }[]
      }
      admin_household_search: {
        Args: {
          p_archived?: boolean
          p_limit?: number
          p_offset?: number
          p_search: string
        }
        Returns: {
          archived_at: string
          created_at: string
          host_email: string
          host_name: string
          id: string
          members: number
          name: string
        }[]
      }
      admin_household_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          grp: string
          households: number
          label: string
        }[]
      }
      admin_invitations: {
        Args: { p_household?: string }
        Returns: {
          created_at: string
          email: string
          expires_at: string
          household_id: string
          household_name: string
          id: string
          invited_by_name: string
          role_name: string
          status: string
        }[]
      }
      admin_issue_events: {
        Args: { p_issue: string }
        Returns: {
          admin_email: string
          body: string
          created_at: string
          delivery: string
          delivery_at: string
          id: string
          kind: string
          status: string
        }[]
      }
      admin_issue_note: {
        Args: { p_body: string; p_issue: string; p_reason: string }
        Returns: undefined
      }
      admin_issue_reply: {
        Args: { p_body: string; p_issue: string; p_reason: string }
        Returns: string
      }
      admin_issue_set_status: {
        Args: { p_issue: string; p_reason: string; p_status: string }
        Returns: undefined
      }
      admin_issue_trends: {
        Args: { p_days?: number }
        Returns: {
          bucket_start: string
          category: string
          issues: number
          status: string
        }[]
      }
      admin_issues: {
        Args: { p_category?: string; p_search?: string; p_status?: string }
        Returns: {
          category: string
          created_at: string
          description: string
          event_count: number
          household_name: string
          id: string
          reopened_at: string
          reporter_email: string
          reporter_name: string
          status: string
          title: string
          updated_at: string
        }[]
      }
      admin_log: {
        Args: {
          p_action: string
          p_detail?: Json
          p_reason: string
          p_target_id: string
          p_target_kind: string
        }
        Returns: number
      }
      admin_log_service: {
        Args: {
          p_action: string
          p_admin_user: string
          p_detail?: Json
          p_reason: string
          p_target_id: string
          p_target_kind: string
        }
        Returns: number
      }
      admin_member_remove: {
        Args: { p_membership: string; p_reason: string }
        Returns: undefined
      }
      admin_member_role: {
        Args: { p_membership: string; p_reason: string; p_role: string }
        Returns: undefined
      }
      admin_offer_sources: {
        Args: Record<PropertyKey, never>
        Returns: {
          failed_7d: number
          households_7d: number
          last_error: string
          last_finished_at: string
          last_offers_found: number
          last_run_at: string
          offers_current: number
          runs_7d: number
          source: string
          suppressed: boolean
        }[]
      }
      admin_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          accounts: number
          failed_syncs: number
          households: number
          open_issues: number
          recent_signups: Json
        }[]
      }
      admin_price_trends: {
        Args: { days_input?: number }
        Returns: {
          change_percent: number
          first_cents: number
          first_seen: string
          high_cents: number
          households: number
          item_key: string
          last_cents: number
          last_seen: string
          low_cents: number
          observations: number
          real_drops: number
          store_name: string
          unit: string
        }[]
      }
      admin_recent_errors: {
        Args: { p_limit?: number }
        Returns: {
          function_name: string
          kind: string
          last_seen: string
          message: string
          occurrences: number
          page: string
          source: string
        }[]
      }
      admin_reset_schedules: {
        Args: {
          p_chores: boolean
          p_household: string
          p_pets: boolean
          p_reason: string
          p_shopping: boolean
        }
        Returns: Json
      }
      admin_retention: {
        Args: { p_weeks?: number }
        Returns: {
          active: number
          cohort_week: string
          households: number
          week_offset: number
        }[]
      }
      admin_review_price: {
        Args: {
          decision_input: string
          observation_input: number
          observed_on_input: string
          reason_input: string
        }
        Returns: undefined
      }
      admin_role_permissions: { Args: { p_role: string }; Returns: string[] }
      admin_save_support_template: {
        Args: { p_body: string; p_id: string; p_name: string; p_reason: string }
        Returns: string
      }
      admin_schedule_preview: { Args: { p_household: string }; Returns: Json }
      admin_screen_views: {
        Args: { p_days?: number }
        Returns: {
          days_seen: number
          screen: string
          views: number
        }[]
      }
      admin_send_support_digest: {
        Args: { p_bell?: boolean; p_email?: boolean; p_reason: string }
        Returns: Json
      }
      admin_send_support_resolved_weekly: {
        Args: { p_reason: string }
        Returns: number
      }
      admin_set_analytics_settings: {
        Args: {
          drop_percent_input: number
          drop_window_days_input: number
          hold_change_percent_input: number
          hold_window_days_input: number
          min_households_input: number
          observation_months_input: number
          reason_input: string
        }
        Returns: undefined
      }
      admin_set_role_permissions: {
        Args: { p_permissions: string[]; p_reason: string; p_role: string }
        Returns: string[]
      }
      admin_set_support_weekly_day: {
        Args: { p_day: number; p_reason: string }
        Returns: number
      }
      admin_store_usage: {
        Args: { weeks_input?: number }
        Returns: {
          department: string
          households: number
          purchases: number
          store_name: string
          week_start: string
        }[]
      }
      admin_support_digest_preview: {
        Args: Record<PropertyKey, never>
        Returns: {
          body: string
          title: string
          waiting: number
        }[]
      }
      admin_support_digest_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          last_bell: number
          last_email_at: string
          last_email_detail: string
          last_email_kind: string
          last_email_status: string
          last_email_to: string
          last_manual: boolean
          last_run_at: string
          last_run_by: string
          next_daily_at: string
          next_weekly_at: string
          weekly_bell: number
          weekly_day: number
          weekly_resolved: number
          weekly_run_at: string
          weekly_run_by: string
        }[]
      }
      admin_support_templates: {
        Args: Record<PropertyKey, never>
        Returns: {
          body: string
          id: string
          name: string
          updated_at: string
        }[]
      }
      admin_table_sizes: {
        Args: Record<PropertyKey, never>
        Returns: {
          estimated_rows: number
          table_name: string
          total_bytes: number
        }[]
      }
      admin_user_timeline: {
        Args: { p_user: string }
        Returns: {
          at: string
          detail: string
          kind: string
          title: string
        }[]
      }
      admin_users: {
        Args: { p_limit?: number; p_search?: string; p_status?: string }
        Returns: {
          confirmed: boolean
          created_at: string
          disabled: boolean
          display_name: string
          email: string
          households: Json
          last_sign_in_at: string
          user_id: string
        }[]
      }
      admin_users_page: {
        Args: {
          p_before?: string
          p_limit?: number
          p_search?: string
          p_status?: string
        }
        Returns: {
          confirmed: boolean
          created_at: string
          disabled: boolean
          display_name: string
          email: string
          household_count: number
          households: Json
          last_active: string
          last_sign_in_at: string
          user_id: string
        }[]
      }
      allowance_is_on: { Args: { hid: string }; Returns: boolean }
      analytics_min_households: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      analytics_price_history_run: {
        Args: { batch_input?: number }
        Returns: number
      }
      analytics_retention_run: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      approve_schedule: { Args: { sched_id: string }; Returns: number }
      are_connected: { Args: { a: string; b: string }; Returns: boolean }
      attachment_conversation_id: {
        Args: { object_name: string }
        Returns: string
      }
      balance_of: { Args: { hid: string; pid: string }; Returns: number }
      budget_balances: {
        Args: { hid: string; tz_input: string }
        Returns: {
          amount_cents: number
          kind: string
          person_a: string
          person_b: string
        }[]
      }
      budget_can_manage: { Args: { hid: string }; Returns: boolean }
      budget_can_see_person: {
        Args: { hid: string; pid: string }
        Returns: boolean
      }
      budget_due_in_month: {
        Args: { day_input: number; month_start: string }
        Returns: string
      }
      budget_is_member: { Args: { hid: string; pid: string }; Returns: boolean }
      budget_money: { Args: { cents: number }; Returns: string }
      can_edit_pet_medical: { Args: { pet_id_input: string }; Returns: boolean }
      can_edit_recipe: { Args: { rid: string }; Returns: boolean }
      can_manage_person: { Args: { pid: string }; Returns: boolean }
      can_read_conversation: { Args: { cid: string }; Returns: boolean }
      can_read_feature_request: {
        Args: { p_request: string }
        Returns: boolean
      }
      can_remove_offer: {
        Args: { added_by: string; hid: string }
        Returns: boolean
      }
      can_see_health_goals: { Args: { pid: string }; Returns: boolean }
      can_see_health_journal: {
        Args: { person_id_input: string }
        Returns: boolean
      }
      can_see_list: {
        Args: {
          hid: string
          ref: string
          s: Database["public"]["Enums"]["scope_type"]
        }
        Returns: boolean
      }
      can_see_meds: { Args: { pid: string }; Returns: boolean }
      can_see_pet_medical: { Args: { pet_id_input: string }; Returns: boolean }
      can_see_points: { Args: { hid: string; pid: string }; Returns: boolean }
      can_see_scoped: {
        Args: {
          hid: string
          ref: string
          s: Database["public"]["Enums"]["scope_type"]
        }
        Returns: boolean
      }
      check_recipe_details: {
        Args: {
          cook_value: number
          cuisine_value: string
          description_value: string
          diets_value: string[]
          prep_value: number
        }
        Returns: undefined
      }
      clear_checked_items: { Args: { hid: string }; Returns: number }
      clear_checked_list_items: {
        Args: { list_id_input: string }
        Returns: number
      }
      close_my_account: { Args: Record<PropertyKey, never>; Returns: Json }
      close_my_account_base: { Args: Record<PropertyKey, never>; Returns: Json }
      complete_home_task: {
        Args: {
          cost_cents_input: number
          done_on_input: string
          note_input: string
          task_id_input: string
        }
        Returns: string
      }
      consume_rate_limit: {
        Args: { p_action: string; p_limit: number; p_window_seconds: number }
        Returns: boolean
      }
      consume_rate_limit_for: {
        Args: {
          p_action: string
          p_limit: number
          p_person: string
          p_window_seconds: number
        }
        Returns: boolean
      }
      conversation_people: {
        Args: { cid: string }
        Returns: {
          display_name: string
          person_id: string
        }[]
      }
      cook_recipe: {
        Args: { multiplier_input?: number; recipe_id_input: string }
        Returns: string
      }
      create_conversation: {
        Args: {
          household_input: string
          kind_input: string
          member_ids: string[]
          title_input: string
        }
        Returns: string
      }
      create_household: { Args: { household_name: string }; Returns: string }
      create_role: {
        Args: { hid: string; perms: string[]; role_name: string }
        Returns: string
      }
      current_person_id: { Args: Record<PropertyKey, never>; Returns: string }
      decide_reward: {
        Args: { approve: boolean; request_id_input: string }
        Returns: undefined
      }
      delete_budget_bill: {
        Args: { bill_id_input: string }
        Returns: undefined
      }
      delete_budget_settlement: {
        Args: { settlement_id_input: string }
        Returns: undefined
      }
      delete_chore_definition: { Args: { def_id: string }; Returns: undefined }
      delete_flyer_upload: {
        Args: { household_id_input: string; upload_id_input: string }
        Returns: number
      }
      delete_health_journal_entry: {
        Args: { entry_id_input: string }
        Returns: undefined
      }
      delete_home_task: { Args: { task_id_input: string }; Returns: undefined }
      delete_household_offer: {
        Args: { household_id_input: string; offer_id_input: string }
        Returns: undefined
      }
      delete_made_photo: { Args: { photo_id_input: string }; Returns: string }
      delete_medication: {
        Args: { medication_id_input: string }
        Returns: undefined
      }
      delete_one_off_chore: { Args: { chore_id: string }; Returns: undefined }
      delete_pet: { Args: { pet_id_input: string }; Returns: undefined }
      delete_pet_condition: {
        Args: { condition_id_input: string }
        Returns: undefined
      }
      delete_pet_medication: {
        Args: { medication_id_input: string }
        Returns: undefined
      }
      delete_pet_routine: {
        Args: { routine_id_input: string }
        Returns: undefined
      }
      delete_points_entry: { Args: { entry_id: string }; Returns: undefined }
      delete_push_subscription: {
        Args: { endpoint_input: string }
        Returns: undefined
      }
      delete_receipt: { Args: { receipt_id_input: string }; Returns: undefined }
      delete_recipe_comment: {
        Args: { comment_id_input: string }
        Returns: undefined
      }
      delete_reward: { Args: { reward_id_input: string }; Returns: undefined }
      delete_role: { Args: { role_id_input: string }; Returns: undefined }
      discard_proposal: { Args: { sched_id: string }; Returns: undefined }
      disconnect_calendar: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      dismiss_setup: { Args: { hid: string }; Returns: undefined }
      edit_message: {
        Args: { body_input: string; message_id_input: string }
        Returns: {
          body: string
          conversation_id: string
          created_at: string
          edited_at: string | null
          id: string
          pinned_at: string | null
          pinned_by: string | null
          reactions: NonNullable<Json>
          reply_to_id: string | null
          sender_id: string
          shared_detail: string | null
          shared_household_id: string | null
          shared_id: string | null
          shared_kind: string | null
          shared_title: string | null
        }
        SetofOptions: {
          from: "*"
          to: "messages"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      edit_recipe_comment: {
        Args: { body_input: string; comment_id_input: string }
        Returns: {
          body: string
          created_at: string
          edited_at: string | null
          household_id: string
          id: string
          person_id: string
          recipe_id: string
        }
        SetofOptions: {
          from: "*"
          to: "recipe_comments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      editable_profiles: {
        Args: { household_id_input: string }
        Returns: {
          can_edit: boolean
          has_login: boolean
          person_id: string
        }[]
      }
      emergency_cards: {
        Args: { hid: string }
        Returns: {
          allergies: string[]
          avoid: string[]
          can_edit: boolean
          card: Json
          conditions: string[]
          custom_conditions: string[]
          diets: string[]
          display_name: string
          has_login: boolean
          medicines: Json
          person_id: string
          visible: boolean
        }[]
      }
      emergency_people_ok: {
        Args: { need_phone: boolean; v: Json }
        Returns: boolean
      }
      error_group_key: {
        Args: { p_kind: string; p_message: string; p_source: string }
        Returns: string
      }
      estimate_shopping_price: {
        Args: {
          hid: string
          name_input: string
          quantity_input: string
          store_input: string
        }
        Returns: number
      }
      export_my_data: { Args: Record<PropertyKey, never>; Returns: Json }
      export_my_data_base: { Args: Record<PropertyKey, never>; Returns: Json }
      feature_activity_rows: {
        Args: { p_since: string }
        Returns: {
          created_at: string
          feature: string
          household_id: string
          label: string
        }[]
      }
      feature_request_status_label: {
        Args: { p_status: string }
        Returns: string
      }
      feature_request_thread: {
        Args: { p_request: string }
        Returns: {
          body: string
          created_at: string
          id: string
          kind: string
          status: string
        }[]
      }
      find_person_by_handle: {
        Args: { code: string }
        Returns: {
          display_name: string
          person_id: string
        }[]
      }
      flyer_uploads_to_purge: {
        Args: { limit_input?: number }
        Returns: {
          id: string
          storage_path: string
        }[]
      }
      follow_store: {
        Args: { household_id_input: string; name_input: string }
        Returns: string
      }
      generate_schedule_proposal: {
        Args: { days_ahead?: number; hid: string }
        Returns: string
      }
      has_permission: { Args: { hid: string; perm: string }; Returns: boolean }
      health_custom_ok: { Args: { custom: Json }; Returns: boolean }
      health_household_summary: { Args: { hid: string }; Returns: Json }
      health_journal_people: {
        Args: { hid: string }
        Returns: {
          can_edit: boolean
          display_name: string
          is_me: boolean
          morning_nudge: boolean
          person_id: string
        }[]
      }
      home_local_today: { Args: { hid: string }; Returns: string }
      home_next_due: {
        Args: {
          done_day: string
          t: Omit<
            Database["public"]["Tables"]["home_tasks"]["Row"],
            Database["public"]["Tables"]["home_tasks"]["ComputedFields"]
          >
        }
        Returns: string
      }
      home_task_finish: {
        Args: {
          by_person: string
          chore_id: string
          cost_input: number
          done_day: string
          note_input: string
          tid: string
        }
        Returns: string
      }
      home_task_issue: { Args: { tid: string }; Returns: undefined }
      home_task_unfinish: { Args: { log_id: string }; Returns: undefined }
      household_in_totals: { Args: { hid: string }; Returns: boolean }
      household_time_zone: { Args: { hid: string }; Returns: string }
      household_today: { Args: { hid: string }; Returns: string }
      houseplant_interval: {
        Args: {
          c: Omit<
            Database["public"]["Tables"]["houseplant_care"]["Row"],
            Database["public"]["Tables"]["houseplant_care"]["ComputedFields"]
          >
          from_day: string
        }
        Returns: number
      }
      ingredient_key: { Args: { name_input: string }; Returns: string }
      ingredient_unit: {
        Args: { unit_input: string }
        Returns: Record<string, unknown>
      }
      invite_member: {
        Args: { hid: string; invitee_email: string; role_id_input: string }
        Returns: string
      }
      is_active_admin: { Args: { hid: string }; Returns: boolean }
      is_active_member: { Args: { hid: string }; Returns: boolean }
      is_host: { Args: { hid: string }; Returns: boolean }
      is_in_unit: { Args: { uid: string }; Returns: boolean }
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      item_category: { Args: { item_input: string }; Returns: string }
      item_price_history: {
        Args: { days_input?: number; hid: string; item_input: string }
        Returns: {
          change_cents: number
          change_percent: number
          kind: string
          observation_id: number
          observed_on: string
          previous_cents: number
          price_cents: number
          quality: string
          quality_reason: string
          real_drop: boolean
          source: string
          store_name: string
          unit: string
        }[]
      }
      list_household_members: {
        Args: { hid: string }
        Returns: {
          display_name: string
          is_self: boolean
          membership_id: string
          person_id: string
          role_id: string
          role_name: string
        }[]
      }
      list_my_connections: {
        Args: Record<PropertyKey, never>
        Returns: {
          connection_id: string
          display_name: string
          incoming: boolean
          person_id: string
          status: Database["public"]["Enums"]["connection_status"]
        }[]
      }
      log_calendar_sync: {
        Args: {
          p_error?: string
          p_fn?: string
          p_household: string
          p_kind: string
          p_ok: boolean
          p_person: string
        }
        Returns: undefined
      }
      log_extra_pet_feeding: {
        Args: {
          day_input: string
          done_at_input?: string
          label_input?: string
          note_input: string
          pet_id_input: string
        }
        Returns: string
      }
      log_houseplant_care: {
        Args: {
          care_id_input: string
          done_on_input: string
          note_input: string
        }
        Returns: string
      }
      log_medication_dose: {
        Args: {
          due_at_input: string
          medication_id_input: string
          status_input: string
        }
        Returns: undefined
      }
      log_pet_care: {
        Args: {
          day_input: string
          force_input: boolean
          note_input: string
          routine_id_input: string
        }
        Returns: string
      }
      mark_calendar_resync_done: {
        Args: { p_household: string }
        Returns: undefined
      }
      mark_conversation_read: { Args: { cid: string }; Returns: undefined }
      mark_notifications_read: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      mark_recipe_read: {
        Args: { recipe_id_input: string }
        Returns: undefined
      }
      may_message: { Args: { a: string; b: string }; Returns: boolean }
      medication_day: {
        Args: { day: string; hid: string }
        Returns: {
          dose: string
          due_at: string
          logged_at: string
          logged_by: string
          medication_id: string
          name: string
          person_id: string
          person_name: string
          scheduled: boolean
          status: string
        }[]
      }
      medication_people: {
        Args: { hid: string }
        Returns: {
          can_choose_caregivers: boolean
          can_see: boolean
          display_name: string
          has_login: boolean
          person_id: string
        }[]
      }
      my_calendar_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          google_email: string
          last_synced_at: string
        }[]
      }
      my_email_notices: { Args: Record<PropertyKey, never>; Returns: boolean }
      my_feature_requests: {
        Args: Record<PropertyKey, never>
        Returns: {
          category: string
          created_at: string
          description: string
          has_screenshot: boolean
          household_name: string
          id: string
          is_public: boolean
          merged_into_title: string
          mine: boolean
          status: string
          title: string
          updated_at: string
          votes: number
        }[]
      }
      my_issue_replies: {
        Args: Record<PropertyKey, never>
        Returns: {
          body: string
          created_at: string
          delivery: string
          issue_id: string
          kind: string
        }[]
      }
      my_issues: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          household_name: string
          id: string
          status: string
          title: string
          updated_at: string
        }[]
      }
      my_pending_invitations: {
        Args: Record<PropertyKey, never>
        Returns: {
          expires_at: string
          household_id: string
          household_name: string
          invitation_id: string
          invited_by_name: string
          role_name: string
        }[]
      }
      my_permissions: { Args: { hid: string }; Returns: string[] }
      my_support_digest: { Args: Record<PropertyKey, never>; Returns: boolean }
      my_unread_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          conversation_id: string
          unread: number
        }[]
      }
      notify_chore_done: {
        Args: { doer: string; hid: string; what: string }
        Returns: undefined
      }
      notify_feature_request_voters: {
        Args: { p_body: string; p_request: string; p_title: string }
        Returns: number
      }
      notify_garden: {
        Args: {
          alert_key_input: string
          body_input: string
          household_id_input: string
          kind_input: string
          title_input: string
        }
        Returns: number
      }
      notify_household_deals: {
        Args: { household_id_input: string }
        Returns: number
      }
      notify_medication: {
        Args: {
          body_input: string
          kind_input: string
          m: Omit<
            Database["public"]["Tables"]["medications"]["Row"],
            Database["public"]["Tables"]["medications"]["ComputedFields"]
          >
          title_input: string
        }
        Returns: number
      }
      nutrition_values_ok: {
        Args: { keys_input: string[]; values_input: Json }
        Returns: boolean
      }
      offer_purge_secret: { Args: Record<PropertyKey, never>; Returns: string }
      offers_retention_run: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      owns_custom_recipe: { Args: { recipe: string }; Returns: boolean }
      owns_workout_routine: { Args: { rid: string }; Returns: boolean }
      owns_workout_session: { Args: { sid: string }; Returns: boolean }
      parse_ingredient_amount: {
        Args: { quantity_input: string }
        Returns: Record<string, unknown>
      }
      person_calendar_household: { Args: { pid: string }; Returns: string }
      person_has_permission: {
        Args: { hid: string; perm: string; pid: string }
        Returns: boolean
      }
      person_permissions: {
        Args: { hid: string; pid: string }
        Returns: string[]
      }
      plan_recipe_cooking: {
        Args: { multiplier_input?: number; recipe_id_input: string }
        Returns: {
          ingredient_name: string
          item_name: string
          needed: string
          pantry_item_id: string
          quantity_after: number
          quantity_before: number
          status: string
          unit: string
          use_amount: number
        }[]
      }
      plan_restock: {
        Args: { hid: string }
        Returns: {
          item_name: string
          new_unit: string
          pantry_item_id: string
          pantry_name: string
          pantry_quantity: number
          pantry_unit: string
          quantity: string
          shopping_item_id: string
          status: string
          suggested_amount: number
        }[]
      }
      points_balances: {
        Args: { hid: string }
        Returns: {
          balance: number
          display_name: string
          earned_this_week: number
          pending: number
          person_id: string
        }[]
      }
      prepare_budget_month: {
        Args: { hid: string; month_input: string; tz_input: string }
        Returns: undefined
      }
      prepare_budget_month_internal: {
        Args: { hid: string; month_input: string; tz_input: string }
        Returns: undefined
      }
      price_changes: {
        Args: { days_input?: number; hid: string }
        Returns: {
          change_cents: number
          change_percent: number
          item_key: string
          kind: string
          observation_id: number
          observed_on: string
          previous_cents: number
          previous_on: string
          price_cents: number
          product_name: string
          real_drop: boolean
          source: string
          store_name: string
          unit: string
        }[]
      }
      price_history_add: {
        Args: {
          obs: Omit<
            Database["public"]["Tables"]["price_observations"]["Row"],
            Database["public"]["Tables"]["price_observations"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      price_history_rebuild: {
        Args: { from_input: string; series_input: string }
        Returns: number
      }
      price_observations_ensure_partitions: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      price_observations_month: {
        Args: { month_input: string }
        Returns: boolean
      }
      price_observe_purchase: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["shopping_prices"]["Row"],
            Database["public"]["Tables"]["shopping_prices"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      price_series_key: {
        Args: {
          household: string
          item: string
          kind: string
          label: string
          location: string
          source: string
          store: string
          unit: string
        }
        Returns: string
      }
      price_withdraw_offer: {
        Args: { offer_input: string; reason_input: string }
        Returns: undefined
      }
      price_withdraw_purchase: {
        Args: { purchase_input: string; reason_input: string }
        Returns: undefined
      }
      public_feature_requests: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_sort?: string
          p_status?: string
        }
        Returns: {
          created_at: string
          id: string
          my_notify: boolean
          my_vote: boolean
          status: string
          title: string
          votes: number
        }[]
      }
      purchase_trends: {
        Args: { days_input?: number; hid: string }
        Returns: {
          average_gap_days: number
          first_bought: string
          item_key: string
          item_name: string
          last_bought: string
          next_likely: string
          times_bought: number
          usual_store_id: string
          window_days: number
        }[]
      }
      push_category: {
        Args: {
          n: Omit<
            Database["public"]["Tables"]["notifications"]["Row"],
            Database["public"]["Tables"]["notifications"]["ComputedFields"]
          >
        }
        Returns: string
      }
      push_one_off_chore: {
        Args: {
          due_input: string
          hid: string
          notes_input: string
          person_input?: string
          routine_input?: string
          title_input: string
        }
        Returns: string
      }
      recipe_pantry_stock: {
        Args: { recipe_id_input: string }
        Returns: {
          have_amount: number
          have_unit: string
          ingredient_name: string
          ingredient_position: number
          item_name: string
          status: string
        }[]
      }
      recipe_photo_folder: {
        Args: { object_name: string; part: number }
        Returns: string
      }
      record_budget_settlement: {
        Args: {
          amount_input: number
          from_input: string
          hid: string
          note_input: string
          settled_on_input: string
          to_input: string
        }
        Returns: string
      }
      record_screen_view: { Args: { p_screen: string }; Returns: undefined }
      refresh_budget_groceries: {
        Args: { hid: string; month_input: string; tz_input: string }
        Returns: undefined
      }
      remove_connection: { Args: { connection_id: string }; Returns: undefined }
      remove_member: {
        Args: { membership_id_input: string }
        Returns: undefined
      }
      remove_store_branch: {
        Args: { branch_id_input: string }
        Returns: undefined
      }
      replace_household_deals: {
        Args: { household_id_input: string; rows_input: Json }
        Returns: number
      }
      replace_household_flipp: {
        Args: {
          flyers_input: Json
          household_id_input: string
          items_input: Json
        }
        Returns: Json
      }
      replace_household_stock: {
        Args: { household_id_input: string; rows_input: Json }
        Returns: number
      }
      replace_weekly_ad: {
        Args: { household_id_input: string; rows_input: Json }
        Returns: number
      }
      reply_to_my_issue: {
        Args: { p_body: string; p_issue: string }
        Returns: string
      }
      report_app_error: {
        Args: {
          browser_input?: string
          kind_input: string
          message_input: string
          page_input?: string
          release_input?: string
          stack_input?: string
        }
        Returns: undefined
      }
      report_function_error: {
        Args: { p_function: string; p_message: string; p_stack?: string }
        Returns: undefined
      }
      report_issue: {
        Args: {
          p_category?: string
          p_description: string
          p_household: string
          p_title: string
        }
        Returns: string
      }
      request_connection: { Args: { target_handle: string }; Returns: string }
      request_flipp_store: {
        Args: {
          household_id_input: string
          merchant_input: string
          note_input?: string
        }
        Returns: undefined
      }
      request_reward: {
        Args: { person_id_input: string; reward_id_input: string }
        Returns: string
      }
      respond_connection: {
        Args: { accept: boolean; connection_id: string }
        Returns: undefined
      }
      respond_invitation: {
        Args: { inv_id: string; should_accept: boolean }
        Returns: string
      }
      restock_from_shopping: {
        Args: { entries: Json; hid: string }
        Returns: number
      }
      retail_location_for: {
        Args: {
          branch: Omit<
            Database["public"]["Tables"]["store_branches"]["Row"],
            Database["public"]["Tables"]["store_branches"]["ComputedFields"]
          >
        }
        Returns: string
      }
      retail_store_for: { Args: { name_input: string }; Returns: string }
      review_household_price: {
        Args: {
          decision_input: string
          household_id_input: string
          observation_input: number
          observed_on_input: string
        }
        Returns: undefined
      }
      revoke_invitation: { Args: { inv_id: string }; Returns: undefined }
      run_deal_check: { Args: Record<PropertyKey, never>; Returns: undefined }
      run_garden_check: { Args: Record<PropertyKey, never>; Returns: undefined }
      save_budget_bill: {
        Args: {
          active_input: boolean
          amount_input: number
          bill_id_input: string
          category_input: string
          due_day_input: number
          due_month_input: number
          due_on_input: string
          frequency_input: string
          hid: string
          name_input: string
          notes_input: string
          shares_input: Json
        }
        Returns: string
      }
      save_chore_definition: {
        Args: {
          active_input?: boolean
          def_id: string
          description_input: string
          frequency_input: string
          hid: string
          minutes_input: number
          month_day_input: number
          title_input: string
          weekdays_input: number[]
        }
        Returns: string
      }
      save_emergency_card: {
        Args: { card_input: Json; person_id_input: string }
        Returns: undefined
      }
      save_health_journal_entry: {
        Args: {
          day_input: string
          details_input: string
          entry_id_input: string
          event_input?: string
          hid: string
          kind_input: string
          medication_input?: string
          person_input: string
          title_input: string
        }
        Returns: string
      }
      save_home_task: {
        Args: {
          active_input: boolean
          assigned_to_input: string
          category_input: string
          every_months_input: number
          hid: string
          lead_days_input: number
          library_key_input: string
          minutes_input: number
          next_due_input: string
          notes_input: string
          points_input: number
          repeat_from_input: string
          task_id_input: string
          title_input: string
        }
        Returns: string
      }
      save_medication: {
        Args: {
          active_input: boolean
          days_input: number[]
          dose_input: string
          ends_on_input: string
          household_id_input: string
          instructions_input: string
          medication_id_input: string
          name_input: string
          person_id_input: string
          refill_at_input: number
          starts_on_input: string
          supply_input: number
          times_input: string[]
        }
        Returns: string
      }
      save_pet: {
        Args: {
          hid: string
          name_input: string
          notes_input: string
          owner_input?: string
          pet_id_input: string
          species_input: string
        }
        Returns: string
      }
      save_pet_condition: {
        Args: {
          condition_id_input: string
          hid: string
          name_input: string
          notes_input: string
          pet_id_input: string
        }
        Returns: string
      }
      save_pet_medication: {
        Args: {
          dose_input: string
          hid: string
          instructions_input: string
          medication_id_input: string
          name_input: string
          pet_id_input: string
          schedule_input: string
        }
        Returns: string
      }
      save_pet_routine: {
        Args: {
          active_input: boolean
          detail_input: string
          frequency_input: string
          hid: string
          kind_input: string
          pet_id_input: string
          routine_id_input: string
          sort_input: number
          time_input: string
          title_input: string
          weekdays_input: number[]
        }
        Returns: string
      }
      save_push_subscription: {
        Args: {
          auth_input: string
          device_input: string
          endpoint_input: string
          p256dh_input: string
        }
        Returns: undefined
      }
      save_receipt: {
        Args: {
          hid: string
          items_input: Json
          paid_by_input: string
          purchased_on_input: string
          source_input: string
          store_input: string
          store_name_input: string
          subtotal_input: number
          tax_input: number
          total_input: number
          tz_input: string
        }
        Returns: string
      }
      save_recipe: {
        Args: {
          based_on_input?: string
          cook_minutes_input?: number
          course_input?: string
          cuisine_input?: string
          description_input?: string
          diets_input?: string[]
          hid: string
          ingredients_input: Json
          instructions_input: string
          prep_minutes_input?: number
          servings_input: number
          source_url_input?: string
          status_input: string
          title_input: string
        }
        Returns: string
      }
      save_reward: {
        Args: {
          active_input: boolean
          cost_input: number
          description_input: string
          hid: string
          reward_id_input: string
          title_input: string
        }
        Returns: string
      }
      scrub_error_text: {
        Args: { input: string; max_length: number }
        Returns: string
      }
      search_messages: {
        Args: { query_input: string }
        Returns: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          sender_id: string
        }[]
      }
      seed_default_roles: { Args: { hid: string }; Returns: string }
      send_budget_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      send_health_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      send_home_reminders: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      send_houseplant_reminders: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      send_medication_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      send_message: {
        Args: {
          body_input: string
          conversation_input: string
          files_input?: Json
          reply_to_input?: string
          share_id_input?: string
          share_kind_input?: string
        }
        Returns: {
          body: string
          conversation_id: string
          created_at: string
          edited_at: string | null
          id: string
          pinned_at: string | null
          pinned_by: string | null
          reactions: NonNullable<Json>
          reply_to_id: string | null
          sender_id: string
          shared_detail: string | null
          shared_household_id: string | null
          shared_id: string | null
          shared_kind: string | null
          shared_title: string | null
        }
        SetofOptions: {
          from: "*"
          to: "messages"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      send_support_digest: { Args: Record<PropertyKey, never>; Returns: number }
      send_support_digest_internal:
        | { Args: { p_force: boolean }; Returns: number }
        | {
            Args: { p_bell: boolean; p_email: boolean; p_force: boolean }
            Returns: number
          }
      send_support_resolved_weekly: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      send_support_resolved_weekly_internal: {
        Args: { p_force: boolean }
        Returns: number
      }
      send_weekly_digests: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      set_allowance_settings: {
        Args: {
          hid: string
          money_on_input: boolean
          rewards_on_input: boolean
        }
        Returns: undefined
      }
      set_bill_share: {
        Args: {
          bill_id_input: string
          person_id_input: string
          share_input: number
        }
        Returns: undefined
      }
      set_budget_settings: {
        Args: {
          hid: string
          reminder_days_input?: number
          started_on_input: string
          time_zone_input?: string
          visibility_input: string
        }
        Returns: undefined
      }
      set_charge_share: {
        Args: {
          charge_id_input: string
          paid_input: number
          person_id_input: string
          share_input: number
        }
        Returns: undefined
      }
      set_chore_done: {
        Args: { assign_id: string; done_input: boolean }
        Returns: undefined
      }
      set_chore_points: {
        Args: { definition_id_input: string; points_input: number }
        Returns: undefined
      }
      set_chore_view_settings: {
        Args: {
          household_id_input: string
          notify_done_input: boolean
          show_all_input: boolean
        }
        Returns: undefined
      }
      set_count_in_totals: {
        Args: { count_input: boolean; household_id_input: string }
        Returns: undefined
      }
      set_current_branch: {
        Args: { branch_id_input: string }
        Returns: undefined
      }
      set_email_notices: { Args: { p_on: boolean }; Returns: undefined }
      set_flipp_settings: {
        Args: {
          enabled_input: boolean
          household_id_input: string
          zip_input: string
        }
        Returns: undefined
      }
      set_flipp_stores: {
        Args: { household_id_input: string; merchants_input: string[] }
        Returns: undefined
      }
      set_garden_location: {
        Args: {
          estimated_input: boolean
          first_frost_input: string
          household_id_input: string
          last_frost_input: string
          lat_input: number
          lon_input: number
          zip_input: string
          zone_input: string
        }
        Returns: undefined
      }
      set_grocery_shares: {
        Args: { hid: string; shares_input: Json }
        Returns: undefined
      }
      set_health_journal_resolved: {
        Args: { entry_id_input: string; resolved_input: boolean }
        Returns: undefined
      }
      set_health_morning_nudge: {
        Args: { on_input: boolean; person_input: string }
        Returns: undefined
      }
      set_household_location: {
        Args: {
          estimated_input: boolean
          first_frost_input: string
          household_id_input: string
          label_input: string
          last_frost_input: string
          lat_input: number
          lon_input: number
          radius_input: number
          zip_input: string
          zone_input: string
        }
        Returns: undefined
      }
      set_medication_caregivers: {
        Args: { caregiver_ids: string[]; person_id_input: string }
        Returns: undefined
      }
      set_member_role: {
        Args: { membership_id_input: string; new_role_id: string }
        Returns: undefined
      }
      set_message_pinned: {
        Args: { message_id_input: string; pinned_input: boolean }
        Returns: {
          body: string
          conversation_id: string
          created_at: string
          edited_at: string | null
          id: string
          pinned_at: string | null
          pinned_by: string | null
          reactions: NonNullable<Json>
          reply_to_id: string | null
          sender_id: string
          shared_detail: string | null
          shared_household_id: string | null
          shared_id: string | null
          shared_kind: string | null
          shared_title: string | null
        }
        SetofOptions: {
          from: "*"
          to: "messages"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_offer_settings: {
        Args: {
          household_id_input: string
          retention_days_input: number
          trend_days_input: number
        }
        Returns: undefined
      }
      set_one_off_done: {
        Args: { assign_id: string; done_input: boolean }
        Returns: undefined
      }
      set_one_off_points: {
        Args: { one_off_id_input: string; points_input: number }
        Returns: undefined
      }
      set_person_diet: {
        Args: {
          allergies_input: string[]
          avoid_input: string[]
          diets_input: string[]
          person_id_input: string
        }
        Returns: undefined
      }
      set_person_health: {
        Args: {
          conditions_input: string[]
          custom_input?: Json
          person_id_input: string
          shared_input: boolean
        }
        Returns: undefined
      }
      set_pet_caregivers: {
        Args: { person_ids: string[]; pet_id_input: string }
        Returns: undefined
      }
      set_push_muted: { Args: { muted_input: string[] }; Returns: undefined }
      set_recipe_book: {
        Args: { book_id_input: string; recipe_id_input: string }
        Returns: undefined
      }
      set_recipe_photo: {
        Args: { photo_path_input: string; recipe_id_input: string }
        Returns: string
      }
      set_routine_pantry: {
        Args: {
          amount_input: number
          pantry_item_input: string
          routine_id_input: string
        }
        Returns: undefined
      }
      set_support_digest: { Args: { p_on: boolean }; Returns: boolean }
      setup_progress: { Args: { hid: string }; Returns: Json }
      share_household: { Args: { a: string; b: string }; Returns: boolean }
      shares_household_with: { Args: { pid: string }; Returns: boolean }
      shopping_offer_matches: {
        Args: { hid: string }
        Returns: {
          ends_on: string
          fetched_at: string
          item_id: string
          item_name: string
          offer_id: string
          price_cents: number
          product_name: string
          retail_store_id: string
          source: string
          starts_on: string
          store_name: string
          unit: string
        }[]
      }
      similar_feature_requests: {
        Args: { p_text: string }
        Returns: {
          id: string
          my_vote: boolean
          status: string
          title: string
          votes: number
        }[]
      }
      stock_pantry_from_scan: {
        Args: {
          amount_input: number
          barcode_input: string
          brand_input: string
          expires_input: string
          hid: string
          image_input: string
          location_input: string
          name_input: string
          pantry_item_input: string
          store_input: string
          unit_input: string
        }
        Returns: {
          added_to_existing: boolean
          pantry_item_id: string
        }[]
      }
      store_usage_run: { Args: { weeks_back?: number }; Returns: number }
      submit_feature_request: {
        Args: {
          p_category?: string
          p_description: string
          p_household: string
          p_public?: boolean
          p_screenshot_path?: string
          p_title: string
        }
        Returns: string
      }
      support_digest_secret: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      support_digest_waiting: {
        Args: Record<PropertyKey, never>
        Returns: {
          body: string
          waiting: number
        }[]
      }
      support_note_email: {
        Args: {
          p_detail?: string
          p_id?: string
          p_kind: string
          p_status: string
          p_to: string
        }
        Returns: undefined
      }
      sync_kroger_deal_store: {
        Args: { household_id_input: string }
        Returns: undefined
      }
      toggle_reaction: {
        Args: { emoji_input: string; message_id_input: string }
        Returns: boolean
      }
      touch_last_active: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      undo_cooking: { Args: { cook_id_input: string }; Returns: undefined }
      undo_home_task: { Args: { log_id_input: string }; Returns: undefined }
      undo_houseplant_care: {
        Args: { log_id_input: string }
        Returns: undefined
      }
      undo_medication_dose: {
        Args: { due_at_input: string; medication_id_input: string }
        Returns: undefined
      }
      undo_pet_log: { Args: { log_id_input: string }; Returns: undefined }
      unfollow_store: { Args: { store_id_input: string }; Returns: undefined }
      update_proposed_assignment: {
        Args: { assign_id: string; due_input: string; person_input: string }
        Returns: undefined
      }
      update_recipe: {
        Args: {
          cook_minutes_input?: number
          course_input?: string
          cuisine_input?: string
          description_input?: string
          details_provided_input?: boolean
          diets_input?: string[]
          ingredients_input: Json
          instructions_input: string
          prep_minutes_input?: number
          recipe_id_input: string
          servings_input: number
          source_url_input?: string
          status_input: string
          title_input: string
        }
        Returns: undefined
      }
      update_role: {
        Args: { perms: string[]; role_id_input: string; role_name: string }
        Returns: undefined
      }
      vote_feature_request: {
        Args: { p_notify?: boolean; p_request: string; p_vote: boolean }
        Returns: number
      }
      watched_items: {
        Args: { household_id_input: string }
        Returns: {
          barcode: string
          item_key: string
          item_name: string
          reason: string
        }[]
      }
      weekly_digest_text: {
        Args: { from_day: string; hid: string; pid: string }
        Returns: string
      }
    }
    Enums: {
      connection_status: "pending" | "accepted"
      conversation_kind: "direct" | "group" | "household"
      scope_type: "household" | "unit" | "person"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      connection_status: ["pending", "accepted"],
      conversation_kind: ["direct", "group", "household"],
      scope_type: ["household", "unit", "person"],
    },
  },
} as const

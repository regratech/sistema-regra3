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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      action_categories: {
        Row: {
          active: boolean
          id: string
          key: string
          label: string
          sort_order: number
        }
        Insert: {
          active?: boolean
          id?: string
          key: string
          label: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          id?: string
          key?: string
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      actions: {
        Row: {
          category_key: string
          created_at: string
          days_to_delivery: number | null
          delivery_date: string | null
          event_id: string
          hidden: boolean
          id: string
          is_user_created: boolean
          notes: string | null
          responsible: string | null
          status: string
          updated_at: string
          user_id: string
          what_to_do: string
        }
        Insert: {
          category_key: string
          created_at?: string
          days_to_delivery?: number | null
          delivery_date?: string | null
          event_id: string
          hidden?: boolean
          id?: string
          is_user_created?: boolean
          notes?: string | null
          responsible?: string | null
          status?: string
          updated_at?: string
          user_id: string
          what_to_do?: string
        }
        Update: {
          category_key?: string
          created_at?: string
          days_to_delivery?: number | null
          delivery_date?: string | null
          event_id?: string
          hidden?: boolean
          id?: string
          is_user_created?: boolean
          notes?: string | null
          responsible?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          what_to_do?: string
        }
        Relationships: [
          {
            foreignKeyName: "actions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      cargos: {
        Row: {
          created_at: string
          id: string
          nome: string
          ordem: number
          owner_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          nome: string
          ordem?: number
          owner_id: string
        }
        Update: {
          created_at?: string
          id?: string
          nome?: string
          ordem?: number
          owner_id?: string
        }
        Relationships: []
      }
      events: {
        Row: {
          created_at: string
          event_category: string | null
          event_date: string
          event_subcategory: string | null
          has_actions: boolean
          hidden: boolean
          id: string
          is_user_created: boolean
          name: string
          sales_potential: string
          suggested_event_id: string | null
          suggestion: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          event_category?: string | null
          event_date: string
          event_subcategory?: string | null
          has_actions?: boolean
          hidden?: boolean
          id?: string
          is_user_created?: boolean
          name: string
          sales_potential?: string
          suggested_event_id?: string | null
          suggestion?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          event_category?: string | null
          event_date?: string
          event_subcategory?: string | null
          has_actions?: boolean
          hidden?: boolean
          id?: string
          is_user_created?: boolean
          name?: string
          sales_potential?: string
          suggested_event_id?: string | null
          suggestion?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      members: {
        Row: {
          acesso_bloqueado_em: string | null
          acesso_bloqueado_por: string | null
          cargo_id: string | null
          created_at: string
          email: string | null
          id: string
          member_user_id: string | null
          name: string
          owner_id: string
          permissions: Json
          updated_at: string
        }
        Insert: {
          acesso_bloqueado_em?: string | null
          acesso_bloqueado_por?: string | null
          cargo_id?: string | null
          created_at?: string
          email?: string | null
          id?: string
          member_user_id?: string | null
          name: string
          owner_id: string
          permissions?: Json
          updated_at?: string
        }
        Update: {
          acesso_bloqueado_em?: string | null
          acesso_bloqueado_por?: string | null
          cargo_id?: string | null
          created_at?: string
          email?: string | null
          id?: string
          member_user_id?: string | null
          name?: string
          owner_id?: string
          permissions?: Json
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          id: string
          name: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          name?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          name?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      solutions: {
        Row: {
          content: string
          created_at: string
          created_by: string
          id: string
          image_url: string | null
          link_url: string | null
          sort_order: number
          title: string
          updated_at: string
          video_url: string | null
        }
        Insert: {
          content?: string
          created_at?: string
          created_by: string
          id?: string
          image_url?: string | null
          link_url?: string | null
          sort_order?: number
          title: string
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          content?: string
          created_at?: string
          created_by?: string
          id?: string
          image_url?: string | null
          link_url?: string | null
          sort_order?: number
          title?: string
          updated_at?: string
          video_url?: string | null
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
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      propagate_action_update: {
        Args: {
          _category_key: string
          _days_to_delivery: number
          _delivery_date: string
          _event_date: string
          _event_name: string
          _new_what_to_do: string
          _old_what_to_do: string
        }
        Returns: undefined
      }
      propagate_category: {
        Args: {
          _category: string
          _event_date: string
          _event_name: string
          _subcategory: string
        }
        Returns: undefined
      }
      propagate_delete_action_category: {
        Args: {
          _category_key: string
          _event_date: string
          _event_name: string
        }
        Returns: undefined
      }
      propagate_event_date: {
        Args: { _event_name: string; _new_date: string; _old_date: string }
        Returns: undefined
      }
      propagate_event_name: {
        Args: { _event_date: string; _new_name: string; _old_name: string }
        Returns: undefined
      }
      propagate_has_actions: {
        Args: {
          _event_date: string
          _event_name: string
          _has_actions: boolean
        }
        Returns: undefined
      }
      propagate_new_action: {
        Args: {
          _category_key: string
          _days_to_delivery: number
          _event_date: string
          _event_name: string
          _what_to_do: string
        }
        Returns: undefined
      }
      propagate_new_event: { Args: { _event_id: string }; Returns: undefined }
      propagate_sales_potential: {
        Args: {
          _event_date: string
          _event_name: string
          _sales_potential: string
        }
        Returns: undefined
      }
      propagate_suggestion: {
        Args: { _event_date: string; _event_name: string; _suggestion: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "user"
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
      app_role: ["admin", "user"],
    },
  },
} as const

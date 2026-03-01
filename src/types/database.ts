export interface Database {
  public: {
    Tables: {
      service_categories: {
        Row: {
          id: string;
          name: string;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          sort_order?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      services: {
        Row: {
          id: string;
          category_id: string | null;
          name: string;
          price: number;
          duration_minutes: number;
          is_active: boolean;
          supports_custom_price: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          category_id?: string | null;
          name: string;
          price: number;
          duration_minutes?: number;
          is_active?: boolean;
          supports_custom_price?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          category_id?: string | null;
          name?: string;
          price?: number;
          duration_minutes?: number;
          is_active?: boolean;
          supports_custom_price?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      staff: {
        Row: {
          id: string;
          name: string;
          phone: string;
          is_active: boolean;
          commission_rate: number;
          station: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          phone?: string;
          is_active?: boolean;
          commission_rate?: number;
          station?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          phone?: string;
          is_active?: boolean;
          commission_rate?: number;
          station?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      orders: {
        Row: {
          id: string;
          order_number: number;
          staff_id: string | null;
          assistant_staff_id: string | null;
          split_ratio: number;
          member_id: string | null;
          customer_name: string;
          customer_phone: string;
          subtotal: number;
          discount: number;
          tip_amount: number;
          tip_to_staff: boolean;
          total: number;
          payment_method: string;
          payment_details: Record<string, unknown>;
          notes: string;
          status: string;
          commission_settled: boolean;
          settled_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_number?: number;
          staff_id?: string | null;
          assistant_staff_id?: string | null;
          split_ratio?: number;
          member_id?: string | null;
          customer_name?: string;
          customer_phone?: string;
          subtotal: number;
          discount?: number;
          tip_amount?: number;
          tip_to_staff?: boolean;
          total: number;
          payment_method?: string;
          payment_details?: Record<string, unknown>;
          notes?: string;
          status?: string;
          commission_settled?: boolean;
          settled_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          order_number?: number;
          staff_id?: string | null;
          assistant_staff_id?: string | null;
          split_ratio?: number;
          member_id?: string | null;
          customer_name?: string;
          customer_phone?: string;
          subtotal?: number;
          discount?: number;
          tip_amount?: number;
          tip_to_staff?: boolean;
          total?: number;
          payment_method?: string;
          payment_details?: Record<string, unknown>;
          notes?: string;
          status?: string;
          commission_settled?: boolean;
          settled_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      order_items: {
        Row: {
          id: string;
          order_id: string;
          service_id: string | null;
          service_name: string;
          price: number;
          quantity: number;
          staff_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          order_id: string;
          service_id?: string | null;
          service_name: string;
          price: number;
          quantity?: number;
          staff_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          order_id?: string;
          service_id?: string | null;
          service_name?: string;
          price?: number;
          quantity?: number;
          staff_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      members: {
        Row: {
          id: string;
          name: string;
          phone: string;
          notes: string;
          balance: number;
          bonus_balance: number;
          points: number;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          phone: string;
          notes?: string;
          balance?: number;
          bonus_balance?: number;
          points?: number;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          phone?: string;
          notes?: string;
          balance?: number;
          bonus_balance?: number;
          points?: number;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      member_transactions: {
        Row: {
          id: string;
          member_id: string;
          type: string;
          amount: number;
          balance_after: number;
          points_change: number;
          points_after: number;
          order_id: string | null;
          description: string;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          member_id: string;
          type: string;
          amount: number;
          balance_after?: number;
          points_change?: number;
          points_after?: number;
          order_id?: string | null;
          description?: string;
          created_by?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          member_id?: string;
          type?: string;
          amount?: number;
          balance_after?: number;
          points_change?: number;
          points_after?: number;
          order_id?: string | null;
          description?: string;
          created_by?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      staff_schedules: {
        Row: {
          id: string;
          staff_id: string;
          work_date: string;
          start_time: string;
          end_time: string;
          station: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          staff_id: string;
          work_date: string;
          start_time?: string;
          end_time?: string;
          station?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          staff_id?: string;
          work_date?: string;
          start_time?: string;
          end_time?: string;
          station?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      draft_orders: {
        Row: {
          id: string;
          staff_id: string | null;
          assistant_staff_id: string | null;
          split_ratio: number;
          member_id: string | null;
          customer_name: string;
          items: unknown;
          discount_percent: number;
          tip_amount: number;
          tip_to_staff: boolean;
          payment_method: string;
          notes: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          staff_id?: string | null;
          assistant_staff_id?: string | null;
          split_ratio?: number;
          member_id?: string | null;
          customer_name?: string;
          items: unknown;
          discount_percent?: number;
          tip_amount?: number;
          tip_to_staff?: boolean;
          payment_method?: string;
          notes?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          staff_id?: string | null;
          assistant_staff_id?: string | null;
          split_ratio?: number;
          member_id?: string | null;
          customer_name?: string;
          items?: unknown;
          discount_percent?: number;
          tip_amount?: number;
          tip_to_staff?: boolean;
          payment_method?: string;
          notes?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      appointments: {
        Row: {
          id: string;
          customer_name: string;
          customer_phone: string;
          member_id: string | null;
          staff_id: string | null;
          start_time: string;
          end_time: string;
          actual_start_time: string | null;
          actual_end_time: string | null;
          actual_amount: number;
          status: string;
          notes: string;
          order_id: string | null;
          draft_order_id: string | null;
          party_size: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          customer_name?: string;
          customer_phone?: string;
          member_id?: string | null;
          staff_id?: string | null;
          start_time: string;
          end_time: string;
          actual_start_time?: string | null;
          actual_end_time?: string | null;
          actual_amount?: number;
          status?: string;
          notes?: string;
          order_id?: string | null;
          draft_order_id?: string | null;
          party_size?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          customer_name?: string;
          customer_phone?: string;
          member_id?: string | null;
          staff_id?: string | null;
          start_time?: string;
          end_time?: string;
          actual_start_time?: string | null;
          actual_end_time?: string | null;
          actual_amount?: number;
          status?: string;
          notes?: string;
          order_id?: string | null;
          draft_order_id?: string | null;
          party_size?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      appointment_services: {
        Row: {
          id: string;
          appointment_id: string;
          service_id: string | null;
          service_name: string;
          price: number;
          duration_minutes: number;
          is_addon: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          appointment_id: string;
          service_id?: string | null;
          service_name?: string;
          price?: number;
          duration_minutes?: number;
          is_addon?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          appointment_id?: string;
          service_id?: string | null;
          service_name?: string;
          price?: number;
          duration_minutes?: number;
          is_addon?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      customer_risk_records: {
        Row: {
          id: string;
          customer_phone: string;
          customer_name: string;
          incident_type: string;
          appointment_id: string | null;
          notes: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          customer_phone?: string;
          customer_name?: string;
          incident_type?: string;
          appointment_id?: string | null;
          notes?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          customer_phone?: string;
          customer_name?: string;
          incident_type?: string;
          appointment_id?: string | null;
          notes?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      appointment_settings: {
        Row: {
          id: string;
          key: string;
          value: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          key: string;
          value?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          key?: string;
          value?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      store_settings: {
        Row: {
          id: string;
          key: string;
          value: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          key: string;
          value?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          key?: string;
          value?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      accounts: {
        Row: {
          id: string;
          username: string;
          display_name: string;
          password_hash: string;
          role: string;
          is_active: boolean;
          last_login: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          username: string;
          display_name?: string;
          password_hash: string;
          role?: string;
          is_active?: boolean;
          last_login?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          username?: string;
          display_name?: string;
          password_hash?: string;
          role?: string;
          is_active?: boolean;
          last_login?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export type ServiceCategory = Database['public']['Tables']['service_categories']['Row'];
export type Service = Database['public']['Tables']['services']['Row'];
export type Staff = Database['public']['Tables']['staff']['Row'];
export type Order = Database['public']['Tables']['orders']['Row'];
export type OrderItem = Database['public']['Tables']['order_items']['Row'];
export type Member = Database['public']['Tables']['members']['Row'];
export type MemberTransaction = Database['public']['Tables']['member_transactions']['Row'];
export type StaffSchedule = Database['public']['Tables']['staff_schedules']['Row'];
export type DraftOrder = Database['public']['Tables']['draft_orders']['Row'];
export type Appointment = Database['public']['Tables']['appointments']['Row'];
export type AppointmentService = Database['public']['Tables']['appointment_services']['Row'];
export type CustomerRiskRecord = Database['public']['Tables']['customer_risk_records']['Row'];
export type AppointmentSetting = Database['public']['Tables']['appointment_settings']['Row'];
export type StoreSetting = Database['public']['Tables']['store_settings']['Row'];
export type Account = Database['public']['Tables']['accounts']['Row'];

export interface CartItem {
  service: Service;
  quantity: number;
  customPrice?: number;
  staffId?: string | null;
}

export interface PaymentSplit {
  method: string;
  amount: number;
}

export type AppointmentStatus = 'pending' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled' | 'no_show' | 'late_cancel';
export type RiskLevel = 'normal' | 'observe' | 'restrict' | 'blacklist';
export type IncidentType = 'no_show' | 'late_cancel' | 'late_arrival';

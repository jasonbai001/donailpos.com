import { supabase } from '../lib/supabase';

const AUDIT_PASSWORD = '5188';

export type AuditAction =
  | 'price_change'
  | 'discount'
  | 'custom_discount'
  | 'refund'
  | 'void'
  | 'balance_adjustment';

export interface AuditEntry {
  action: AuditAction;
  operator: string;
  operator_id: string;
  store_name: string;
  order_id?: string;
  order_number?: number;
  member_id?: string;
  member_name?: string;
  reason: string;
  before_value: string;
  after_value: string;
  diff: number;
  metadata?: Record<string, unknown>;
}

export function verifyAuditPassword(password: string): boolean {
  return password === AUDIT_PASSWORD;
}

export async function writeAuditLog(entry: AuditEntry): Promise<boolean> {
  const { error } = await supabase.from('audit_logs').insert({
    action: entry.action,
    operator: entry.operator,
    operator_id: entry.operator_id,
    store_name: entry.store_name,
    order_id: entry.order_id || null,
    order_number: entry.order_number || null,
    member_id: entry.member_id || null,
    member_name: entry.member_name || '',
    reason: entry.reason,
    before_value: entry.before_value,
    after_value: entry.after_value,
    diff: entry.diff,
    metadata: entry.metadata || {},
  });
  return !error;
}

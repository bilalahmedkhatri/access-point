"use server";

import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

export interface DashboardStats {
  total_users: number;
  active_users: number;
  pending_deposits: number;
  pending_withdrawals: number;
  total_deposits: number;
  total_withdrawals: number;
  platform_revenue: number;
  today_deposits: number;
  today_withdrawals: number;
  payment_limits: {
    number: string;
    type: string;
    account_name: string;
    received: number;
    limit_amount: number;
  }[];
  pending_requests: {
    id: number;
    type: "deposit" | "withdrawal";
    user_name: string;
    amount: number;
    method: string;
    reference: string;
    status: string;
    created_at: string;
  }[];
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("admin_get_dashboard_stats");
  if (error) throw new Error(error.message);
  return data as DashboardStats;
}

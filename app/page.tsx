"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import Card from "@/components/ui/Card";
import StatCard from "@/components/dashboard/StatCard";
import StatusBadge from "@/components/ui/StatusBadge";
import Link from "next/link";
import Pagination from "@/components/ui/Pagination";
import { getDashboardStats, type DashboardStats } from "@/app/actions/dashboard";

function timeAgo(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const secs = Math.floor(diffMs / 1000);
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString();
}

function SortIcon({ active, dir }: { active: boolean; dir: "asc" | "desc" }) {
  return <span className="ml-1 text-[10px]">{active ? (dir === "asc" ? "\u25B2" : "\u25BC") : "\u25B4\u25BE"}</span>;
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const isAdmin = user?.role === "administrator";
  const perms = user?.permissions || {};
  const canViewRevenue = isAdmin || !!perms["dashboard-revenue"];
  const canViewLimits = isAdmin || !!perms["dashboard-limits"];

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  const fetchStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getDashboardStats();
      setStats(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load dashboard data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchStats(); }, [fetchStats]);

  const handleSort = (key: string) => {
    setSort((prev) => prev?.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" });
  };

  const filtered = useMemo(() => {
    if (!stats) return [];
    let result = stats.pending_requests;
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter((r) =>
        String(r.id).includes(q) || r.user_name.toLowerCase().includes(q) || r.type.toLowerCase().includes(q) ||
        r.amount.toString().includes(q) || r.method.toLowerCase().includes(q) || r.reference.toLowerCase().includes(q)
      );
    }
    if (sort) {
      result = [...result].sort((a, b) => {
        const aVal = (a as any)[sort.key];
        const bVal = (b as any)[sort.key];
        if (typeof aVal === "number") return sort.dir === "asc" ? aVal - bVal : bVal - aVal;
        return sort.dir === "asc" ? String(aVal).localeCompare(String(bVal)) : String(bVal).localeCompare(String(aVal));
      });
    }
    return result;
  }, [stats, search, sort]);

  const totalPages = Math.ceil(filtered.length / rowsPerPage);
  const paginated = useMemo(() => {
    const start = (page - 1) * rowsPerPage;
    return filtered.slice(start, start + rowsPerPage);
  }, [filtered, page, rowsPerPage]);

  function SortTh({ label, sortKey, className = "" }: { label: string; sortKey: string; className?: string }) {
    return (
      <th className={`pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider cursor-pointer select-none hover:text-foreground ${className}`} onClick={() => handleSort(sortKey)}>
        {label}<SortIcon active={sort?.key === sortKey} dir={sort?.key === sortKey ? sort.dir : "asc"} />
      </th>
    );
  }

  const todayVolume = stats ? (stats.today_deposits + stats.today_withdrawals) : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Admin Dashboard</h1>
        <p className="text-sm text-muted">Manage deposits, withdrawals & payment numbers</p>
      </div>

      {loading && !stats && (
        <div className="flex items-center justify-center py-12">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-600">
          <p className="font-medium">Error loading dashboard</p>
          <p className="mt-1">{error}</p>
          <button onClick={fetchStats}
            className="mt-3 rounded-lg bg-red-500/20 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-500/30 transition-colors cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {stats && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Total Users" value={String(stats.total_users)} change="Excludes admin & staff" />
            <StatCard label="Active Users" value={String(stats.active_users)} change="Active clients" />
            <StatCard label="Pending Deposits" value={String(stats.pending_deposits)} change="Needs approval" />
            <StatCard label="Pending Withdrawals" value={String(stats.pending_withdrawals)} change="Needs approval" />
          </div>

          {canViewRevenue && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Total Deposits" value={`Rs.${stats.total_deposits.toLocaleString()}`} change="All time" />
              <StatCard label="Total Withdrawals" value={`Rs.${stats.total_withdrawals.toLocaleString()}`} change="All time" />
              <StatCard label="Platform Revenue" value={`Rs.${stats.platform_revenue.toLocaleString()}`} change="Total profit" positive={false} />
              <StatCard label="Today's Volume" value={`Rs.${todayVolume.toLocaleString()}`} change="Processed today" />
            </div>
          )}

          {canViewLimits && stats.payment_limits.length > 0 && (
            <Card>
              <h2 className="font-semibold text-sm mb-1">Payment Number Limits</h2>
              <p className="text-xs text-muted mb-4">Total amount received per number — rotate when nearing limit</p>
              <div className="grid gap-3 sm:grid-cols-3">
                {stats.payment_limits.map((n) => {
                  const pct = Math.round((n.received / n.limit_amount) * 100);
                  const nearLimit = pct >= 80;
                  return (
                    <div key={n.number} className={`rounded-xl border p-4 ${nearLimit ? "border-red-500/30 bg-red-500/5" : "border-border bg-surface"}`}>
                      <div className="flex items-center justify-between mb-2">
                        <div>
                          <p className="text-sm font-medium">{n.type}</p>
                          <p className="text-xs text-muted font-mono">{n.number}</p>
                        </div>
                        <Link href="/payment-numbers" className="text-xs text-primary hover:underline">Manage</Link>
                      </div>
                      <p className="text-xs text-muted mb-1.5">{n.account_name}</p>
                      <div className="flex items-center justify-between text-sm mb-1.5">
                        <span className="font-medium">Rs.{n.received.toLocaleString()}</span>
                        <span className="text-muted">/ Rs.{n.limit_amount.toLocaleString()}</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-border overflow-hidden">
                        <div className={`h-full rounded-full transition-all ${nearLimit ? "bg-red-500" : "bg-primary"}`} style={{ width: `${pct}%` }} />
                      </div>
                      <p className={`text-xs mt-1.5 font-medium ${nearLimit ? "text-red-400" : "text-muted"}`}>
                        {pct}% used {nearLimit ? "\u2014 Consider rotating this number" : ""}
                      </p>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          <Card>
            <div className="flex items-center justify-between mb-4 gap-4 flex-wrap">
              <div>
                <h2 className="font-semibold text-sm">Pending Requests</h2>
                <p className="text-xs text-muted">Awaiting your approval</p>
              </div>
              <div className="flex items-center gap-3">
                <div className="relative w-full sm:w-60">
                  <svg className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                  </svg>
                  <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                    className="block w-full rounded-xl border border-border bg-white pl-10 pr-4 py-2 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
                    placeholder="Search requests..." />
                </div>
              </div>
            </div>

            {filtered.length === 0 && (
              <p className="text-sm text-muted text-center py-8">No requests match your search.</p>
            )}

            {filtered.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <SortTh label="ID" sortKey="id" />
                      <SortTh label="User" sortKey="user_name" />
                      <SortTh label="Type" sortKey="type" />
                      <SortTh label="Amount" sortKey="amount" />
                      <SortTh label="Method" sortKey="method" />
                      <SortTh label="Reference" sortKey="reference" />
                      <SortTh label="Status" sortKey="status" />
                      <SortTh label="Date" sortKey="created_at" className="text-right" />
                      <th className="pb-3 text-right font-medium text-muted text-xs uppercase tracking-wider">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {paginated.map((r) => (
                      <tr key={`${r.type}-${r.id}`}>
                        <td className="py-3 text-xs font-mono text-muted">#{r.id}</td>
                        <td className="py-3 text-sm font-medium">{r.user_name}</td>
                        <td className="py-3 text-sm">{r.type === "deposit" ? "Deposit" : "Withdrawal"}</td>
                        <td className="py-3 text-sm font-medium">Rs.{(r.amount ?? 0).toLocaleString()}</td>
                        <td className="py-3 text-sm">{r.method}</td>
                        <td className="py-3 text-xs font-mono text-muted">{r.reference}</td>
                        <td className="py-3"><StatusBadge status="pending" /></td>
                        <td className="py-3 text-right text-sm text-muted">{timeAgo(r.created_at)}</td>
                        <td className="py-3 text-right">
                          <Link href={r.type === "deposit" ? "/deposits" : "/withdrawals"}
                            className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/20 transition-colors cursor-pointer">
                            Process
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex flex-col gap-4 border-t border-border pt-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-3 text-sm">
                <span className="text-muted">Show</span>
                <select value={rowsPerPage} onChange={(e) => { setRowsPerPage(Number(e.target.value)); setPage(1); }}
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/20">
                  <option value={10}>10</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
                <span className="text-muted">entries</span>
              </div>
              <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

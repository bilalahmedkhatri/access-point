"use client";

import { useMemo, useState } from "react";
import Card from "@/components/ui/Card";
import StatusBadge from "@/components/ui/StatusBadge";
import Pagination from "@/components/ui/Pagination";
import Link from "next/link";

const allTxs = [
  { id: 1, user: "Ali Khan", type: "Deposit", amount: 5000, method: "Easypaisa", status: "completed", date: "2026-05-14" },
  { id: 2, user: "Sara Ahmed", type: "Deposit", amount: 12000, method: "JazzCash", status: "approved", date: "2026-05-14" },
  { id: 3, user: "Bilal Hassan", type: "Withdrawal", amount: 15000, method: "Easypaisa", status: "approved", date: "2026-05-13" },
  { id: 4, user: "Usman Ali", type: "Withdrawal", amount: 3000, method: "JazzCash", status: "pending", date: "2026-05-13" },
  { id: 5, user: "Zainab Fatima", type: "Deposit", amount: 8500, method: "Easypaisa", status: "approved", date: "2026-05-12" },
  { id: 6, user: "Ali Khan", type: "Deposit", amount: 2000, method: "JazzCash", status: "completed", date: "2026-05-12" },
  { id: 7, user: "Sana Malik", type: "Withdrawal", amount: 7500, method: "Easypaisa", status: "rejected", date: "2026-05-11" },
  { id: 8, user: "Fatima Noor", type: "Deposit", amount: 2000, method: "Crypto", status: "rejected", date: "2026-05-11" },
  { id: 9, user: "Bilal Hassan", type: "Deposit", amount: 15000, method: "Easypaisa", status: "completed", date: "2026-05-10" },
  { id: 10, user: "Usman Ali", type: "Withdrawal", amount: 500, method: "JazzCash", status: "completed", date: "2026-05-10" },
  { id: 11, user: "Sara Ahmed", type: "Deposit", amount: 3000, method: "JazzCash", status: "completed", date: "2026-05-09" },
  { id: 12, user: "Ali Khan", type: "Withdrawal", amount: 1000, method: "Easypaisa", status: "completed", date: "2026-05-09" },
];

function SortIcon({ active, dir }: { active: boolean; dir: "asc" | "desc" }) {
  return <span className="ml-1 text-[10px]">{active ? (dir === "asc" ? "\u25B2" : "\u25BC") : "\u25B4\u25BE"}</span>;
}

export default function AdminTransactionsPage() {
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);

  const filtered = useMemo(() => {
    let result = allTxs;
    if (search.trim()) {
      const q = search.toLowerCase();
      result = allTxs.filter((tx) => tx.user.toLowerCase().includes(q) || tx.type.toLowerCase().includes(q) || tx.amount.toString().includes(q) || tx.method.toLowerCase().includes(q) || tx.status.toLowerCase().includes(q) || tx.date.includes(q));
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
  }, [search, sort]);

  const totalPages = Math.ceil(filtered.length / rowsPerPage);
  const txs = useMemo(() => { const s = (page - 1) * rowsPerPage; return filtered.slice(s, s + rowsPerPage); }, [filtered, page, rowsPerPage]);

  function SortTh({ label, sortKey, className = "" }: { label: string; sortKey: string; className?: string }) {
    return (
      <th className={`px-6 py-4 text-left text-xs font-semibold uppercase tracking-wider text-muted cursor-pointer select-none hover:text-foreground ${className}`} onClick={() => setSort(sort?.key === sortKey ? { key: sortKey, dir: sort.dir === "asc" ? "desc" : "asc" } : { key: sortKey, dir: "asc" })}>
        {label}<SortIcon active={sort?.key === sortKey} dir={sort?.key === sortKey ? sort.dir : "asc"} />
      </th>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Transaction History</h1>
          <p className="text-sm text-muted">All deposits & withdrawals processed on the platform</p>
        </div>
        <div className="relative w-full sm:w-72">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
          </svg>
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
            className="block w-full rounded-xl border border-border bg-white pl-10 pr-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
            placeholder="Search by user, type, method..." />
        </div>
      </div>

      {filtered.length === 0 && <Card><p className="text-sm text-muted text-center py-8">No transactions match your search.</p></Card>}

      {filtered.length > 0 && (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[750px]">
              <thead className="bg-surface/60">
                <tr className="border-b border-border">
                  <SortTh label="Date" sortKey="date" />
                  <SortTh label="User" sortKey="user" />
                  <SortTh label="Type" sortKey="type" />
                  <SortTh label="Amount" sortKey="amount" className="text-right" />
                  <SortTh label="Method" sortKey="method" />
                  <SortTh label="Status" sortKey="status" className="text-center" />
                </tr>
              </thead>
              <tbody>
                {txs.map((tx) => {
                  const statusEl = <StatusBadge status={tx.status} />;
                  return (
                    <tr key={tx.id} className="border-b border-border transition-colors hover:bg-surface/40">
                      <td className="px-6 py-4 text-sm text-muted">{tx.date}</td>
                      <td className="px-6 py-4 text-sm font-medium">{tx.user}</td>
                      <td className="px-6 py-4 text-sm">{tx.type}</td>
                      <td className={`px-6 py-4 text-right text-sm font-semibold ${tx.type === "Deposit" ? "text-primary" : "text-red-400"}`}>Rs.{tx.amount.toLocaleString()}</td>
                      <td className="px-6 py-4 text-sm text-muted">{tx.method}</td>
                      <td className="px-6 py-4 text-center">
                        {tx.status === "pending" ? <Link href={tx.type === "Deposit" ? "/deposits" : "/withdrawals"}>{statusEl}</Link> : statusEl}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-4 border-t border-border px-6 py-4 md:flex-row md:items-center md:justify-between">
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
      )}
    </div>
  );
}

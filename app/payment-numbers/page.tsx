"use client";

import { useState, useMemo } from "react";
import Card from "@/components/ui/Card";
import StatusBadge from "@/components/ui/StatusBadge";
import Pagination from "@/components/ui/Pagination";

function SortIcon({ active, dir }: { active: boolean; dir: "asc" | "desc" }) {
  return <span className="ml-1 text-[10px]">{active ? (dir === "asc" ? "\u25B2" : "\u25BC") : "\u25B4\u25BE"}</span>;
}

interface PaymentNumber {
  id: string;
  type: "Easypaisa" | "JazzCash";
  number: string;
  accountName: string;
  received: number;
  limit: number;
  status: "active" | "inactive";
}

const initialNumbers: PaymentNumber[] = [
  { id: "PN-001", type: "Easypaisa", number: "0300-1234567", accountName: "ROI AI Trading", received: 185000, limit: 500000, status: "active" },
  { id: "PN-002", type: "JazzCash", number: "0300-7654321", accountName: "ROI AI Trading", received: 332390, limit: 500000, status: "active" },
  { id: "PN-003", type: "Easypaisa", number: "0301-9876543", accountName: "Muhammad Ali", received: 450000, limit: 500000, status: "active" },
  { id: "PN-004", type: "JazzCash", number: "0302-5544332", accountName: "Fatima Enterprises", received: 0, limit: 500000, status: "inactive" },
];

export default function PaymentNumbersPage() {
  const [numbers, setNumbers] = useState(initialNumbers);
  const [showAdd, setShowAdd] = useState(false);
  const [newNumber, setNewNumber] = useState({ type: "Easypaisa" as "Easypaisa" | "JazzCash", number: "", accountName: "", received: "", limit: "500000" });
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);

  const filtered = useMemo(() => {
    let result = numbers;
    if (search.trim()) {
      const q = search.toLowerCase();
      result = numbers.filter((n) => n.id.toLowerCase().includes(q) || n.type.toLowerCase().includes(q) || n.number.toLowerCase().includes(q) || n.accountName.toLowerCase().includes(q) || n.status.toLowerCase().includes(q));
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
  }, [numbers, search, sort]);

const totalPages = Math.ceil(filtered.length / rowsPerPage);
const paginated = useMemo(() => {
  const start = (page - 1) * rowsPerPage;
  return filtered.slice(start, start + rowsPerPage);
}, [filtered, page, rowsPerPage]);

const toggleStatus = (id: string) => {
  setNumbers((prev) => prev.map((n) => n.id === id ? { ...n, status: n.status === "active" ? "inactive" : "active" } : n));
};

const handleAdd = () => {
  if (!newNumber.number.trim() || !newNumber.accountName.trim()) return;
  const id = `PN-${String(numbers.length + 1).padStart(3, "0")}`;
  setNumbers((prev) => [...prev, { ...newNumber, id, received: Number(newNumber.received) || 0, limit: Number(newNumber.limit) || 500000, status: "active" }]);
  setNewNumber({ type: "Easypaisa", number: "", accountName: "", received: "", limit: "500000" });
  setShowAdd(false);
};

const activeCount = numbers.filter((n) => n.status === "active").length;

return (
  <div className="space-y-6">
    <div className="flex items-center justify-between gap-4 flex-wrap">
      <div className="flex items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Payment Numbers</h1>
          <p className="text-sm text-muted">Manage Easypaisa & JazzCash receiving numbers</p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <div className="relative w-full sm:w-60">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
          </svg>
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
            className="block w-full rounded-xl border border-border bg-white pl-10 pr-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
            placeholder="Search numbers..." />
        </div>
        <button onClick={() => setShowAdd(!showAdd)}
          className="rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-primary-dark transition-colors whitespace-nowrap">
          {showAdd ? "Cancel" : "Add Number"}
        </button>
      </div>
    </div>

    <div className="grid gap-4 sm:grid-cols-3">
      <div className="rounded-xl border border-border bg-surface-elevated p-4">
        <p className="text-xs font-medium text-muted">Total Numbers</p>
        <p className="mt-1 text-2xl font-bold">{numbers.length}</p>
      </div>
      <div className="rounded-xl border border-border bg-surface-elevated p-4">
        <p className="text-xs font-medium text-muted">Active</p>
        <p className="mt-1 text-2xl font-bold text-primary">{activeCount}</p>
      </div>
      <div className="rounded-xl border border-border bg-surface-elevated p-4">
        <p className="text-xs font-medium text-muted">Inactive</p>
        <p className="mt-1 text-2xl font-bold text-red-400">{numbers.length - activeCount}</p>
      </div>
    </div>

    {showAdd && (
      <Card>
        <h2 className="font-semibold text-sm mb-4">Add New Number</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium mb-1.5">Type</label>
            <select value={newNumber.type} onChange={(e) => setNewNumber({ ...newNumber, type: e.target.value as "Easypaisa" | "JazzCash" })}
              className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors">
              <option value="Easypaisa">Easypaisa</option>
              <option value="JazzCash">JazzCash</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">Phone Number</label>
            <input type="text" value={newNumber.number} onChange={(e) => setNewNumber({ ...newNumber, number: e.target.value })}
              className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
              placeholder="03XX-XXXXXXX" />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 mt-5">
          <div>
            <label className="block text-sm font-medium mb-1.5">Account Name</label>
            <input type="text" value={newNumber.accountName} onChange={(e) => setNewNumber({ ...newNumber, accountName: e.target.value })}
              className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
              placeholder="Full name / business" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">Limit (Rs.)</label>
            <input type="number" value={newNumber.limit} onChange={(e) => setNewNumber({ ...newNumber, limit: e.target.value })}
              className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
              placeholder="500000" />
          </div>
        </div>
        <button onClick={handleAdd} disabled={!newNumber.number.trim() || !newNumber.accountName.trim()}
          className="mt-4 rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-white hover:bg-primary-dark disabled:opacity-40 transition-colors">
          Save Number
        </button>
      </Card>
    )}

    {filtered.length === 0 && (
      <Card>
        <p className="text-sm text-muted text-center py-8">No payment numbers match your search.</p>
      </Card>
    )}

    {filtered.length > 0 && (
      <Card>
        <h2 className="font-semibold text-sm mb-4">All Numbers</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider cursor-pointer select-none hover:text-foreground" onClick={() => setSort(sort?.key === "id" ? { key: "id", dir: sort.dir === "asc" ? "desc" : "asc" } : { key: "id", dir: "asc" })}>ID<SortIcon active={sort?.key === "id"} dir={sort?.key === "id" ? sort.dir : "asc"} /></th>
                <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider cursor-pointer select-none hover:text-foreground" onClick={() => setSort(sort?.key === "type" ? { key: "type", dir: sort.dir === "asc" ? "desc" : "asc" } : { key: "type", dir: "asc" })}>Type<SortIcon active={sort?.key === "type"} dir={sort?.key === "type" ? sort.dir : "asc"} /></th>
                <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider cursor-pointer select-none hover:text-foreground" onClick={() => setSort(sort?.key === "number" ? { key: "number", dir: sort.dir === "asc" ? "desc" : "asc" } : { key: "number", dir: "asc" })}>Number<SortIcon active={sort?.key === "number"} dir={sort?.key === "number" ? sort.dir : "asc"} /></th>
                <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider cursor-pointer select-none hover:text-foreground" onClick={() => setSort(sort?.key === "accountName" ? { key: "accountName", dir: sort.dir === "asc" ? "desc" : "asc" } : { key: "accountName", dir: "asc" })}>Account Name<SortIcon active={sort?.key === "accountName"} dir={sort?.key === "accountName" ? sort.dir : "asc"} /></th>
                <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider">Limit</th>
                <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider cursor-pointer select-none hover:text-foreground" onClick={() => setSort(sort?.key === "status" ? { key: "status", dir: sort.dir === "asc" ? "desc" : "asc" } : { key: "status", dir: "asc" })}>Status<SortIcon active={sort?.key === "status"} dir={sort?.key === "status" ? sort.dir : "asc"} /></th>
                <th className="pb-3 text-right font-medium text-muted text-xs uppercase tracking-wider">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {paginated.map((n) => (
                <tr key={n.id}>
                  <td className="py-3 text-xs font-mono text-muted">{n.id}</td>
                  <td className="py-3">
                    <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${n.type === "Easypaisa" ? "text-primary" : "text-blue-400"}`}>
                      {n.type === "Easypaisa" ? (
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 1.5H8.25A2.25 2.25 0 006 3.75v16.5a2.25 2.25 0 002.25 2.25h7.5A2.25 2.25 0 0018 20.25V3.75a2.25 2.25 0 00-2.25-2.25H13.5m-3 0V3h3V1.5m-3 0h3m-3 18.75h3" />
                        </svg>
                      ) : (
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5z" />
                        </svg>
                      )}
                      {n.type}
                    </span>
                  </td>
                  <td className="py-3 text-sm font-mono">{n.number}</td>
                  <td className="py-3 text-sm">{n.accountName}</td>
                  <td className="py-3">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-medium text-foreground">Rs.{n.received.toLocaleString()}</span>
                        <span className="text-muted">/ Rs.{n.limit.toLocaleString()}</span>
                      </div>
                      <div className="h-1.5 w-28 rounded-full bg-border overflow-hidden">
                        <div className={`h-full rounded-full ${n.received / n.limit >= 0.8 ? "bg-red-500" : "bg-primary"}`}
                          style={{ width: `${Math.min((n.received / n.limit) * 100, 100)}%` }} />
                      </div>
                    </div>
                  </td>
                  <td className="py-3"><StatusBadge status={n.status} /></td>
                  <td className="py-3 text-right">
                    <button onClick={() => toggleStatus(n.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${n.status === "active"
                        ? "bg-red-500/10 text-red-400 hover:bg-red-500/20"
                        : "bg-primary/10 text-primary hover:bg-primary/20"
                        }`}>
                      {n.status === "active" ? "Deactivate" : "Activate"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
    )}
  </div>
);
}

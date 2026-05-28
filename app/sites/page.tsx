"use client";

import { useState, useMemo, useEffect } from "react";
import Card from "@/components/ui/Card";
import StatusBadge from "@/components/ui/StatusBadge";
import Pagination from "@/components/ui/Pagination";
import { createClient } from "@/utils/supabase/client";

interface Site {
  id: number;
  site_name: string;
  domain: string;
  is_active: boolean;
  total_users: number;
  total_staff: number;
  pending_deposits: number;
  pending_withdrawals: number;
  active_numbers: number;
  today_volume: number;
  created_at: string;
}

function SortIcon({ active, dir }: { active: boolean; dir: "asc" | "desc" }) {
  return <span className="ml-1 text-[10px]">{active ? (dir === "asc" ? "\u25B2" : "\u25BC") : "\u25B4\u25BE"}</span>;
}

function SortTh({ label, sortKey, sort, setSort, className = "" }: { label: string; sortKey: string; sort: { key: string; dir: "asc" | "desc" } | null; setSort: (s: { key: string; dir: "asc" | "desc" } | null) => void; className?: string }) {
  return (
    <th className={`pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider cursor-pointer select-none hover:text-foreground ${className}`} onClick={() => setSort(sort?.key === sortKey ? { key: sortKey, dir: sort.dir === "asc" ? "desc" : "asc" } : { key: sortKey, dir: "asc" })}>
      {label}<SortIcon active={sort?.key === sortKey} dir={sort?.key === sortKey ? sort.dir : "asc"} />
    </th>
  );
}

function sortData<T>(data: T[], sort: { key: string; dir: "asc" | "desc" } | null): T[] {
  if (!sort) return data;
  return [...data].sort((a, b) => {
    const aVal = (a as any)[sort.key];
    const bVal = (b as any)[sort.key];
    if (typeof aVal === "number") return sort.dir === "asc" ? aVal - bVal : bVal - aVal;
    return sort.dir === "asc" ? String(aVal).localeCompare(String(bVal)) : String(bVal).localeCompare(String(aVal));
  });
}

export default function SitesPage() {
  const [sites, setSites] = useState<Site[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [newSite, setNewSite] = useState({ site_name: "", domain: "", default_currency: "USD", pkr_rate: "278.5", bonus_percent: "10" });

  const [editingSite, setEditingSite] = useState<Site | null>(null);
  const [editForm, setEditForm] = useState({ site_name: "", domain: "", default_currency: "USD", pkr_rate: "", bonus_percent: "" });

  const supabase = createClient();

  const fetchSites = async () => {
    setLoading(true);
    setError("");
    const { data, error: rpcError } = await supabase.rpc("admin_get_sites");
    if (rpcError) {
      setError(rpcError.message);
    } else if (data) {
      setSites(data as Site[]);
    }
    setLoading(false);
  };

  useEffect(() => { fetchSites(); }, []);

  const filtered = useMemo(() => {
    let result = sites;
    if (search.trim()) {
      const q = search.toLowerCase();
      result = sites.filter((s) =>
        s.site_name.toLowerCase().includes(q) ||
        s.domain.toLowerCase().includes(q) ||
        String(s.id).includes(q)
      );
    }
    return sortData(result, sort);
  }, [sites, search, sort]);

  const totalPages = Math.ceil(filtered.length / rowsPerPage);
  const paginated = useMemo(() => {
    const start = (page - 1) * rowsPerPage;
    return filtered.slice(start, start + rowsPerPage);
  }, [filtered, page, rowsPerPage]);

  const activeCount = sites.filter((s) => s.is_active).length;

  const handleCreate = async () => {
    if (!newSite.site_name.trim() || !newSite.domain.trim()) return;
    const { error: rpcError } = await supabase.rpc("admin_create_site", {
      p_site_name: newSite.site_name.trim(),
      p_domain: newSite.domain.trim(),
      p_default_currency: newSite.default_currency,
      p_pkr_rate: Number(newSite.pkr_rate),
      p_bonus_percent: Number(newSite.bonus_percent),
    });
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setNewSite({ site_name: "", domain: "", default_currency: "USD", pkr_rate: "278.5", bonus_percent: "10" });
    setShowCreate(false);
    await fetchSites();
  };

  const startEdit = (site: Site) => {
    setEditingSite(site);
    setEditForm({
      site_name: site.site_name,
      domain: site.domain,
      default_currency: "USD",
      pkr_rate: String(site.today_volume || "278.5"),
      bonus_percent: "10",
    });
  };

  const handleUpdate = async () => {
    if (!editingSite) return;
    const payload: Record<string, any> = { p_site_id: editingSite.id };
    if (editForm.site_name.trim() && editForm.site_name.trim() !== editingSite.site_name) {
      payload.p_site_name = editForm.site_name.trim();
    }
    if (editForm.domain.trim() && editForm.domain.trim() !== editingSite.domain) {
      payload.p_domain = editForm.domain.trim();
    }
    const { error: rpcError } = await supabase.rpc("admin_update_site", payload);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setEditingSite(null);
    await fetchSites();
  };

  const handleToggle = async (siteId: number) => {
    const { error: rpcError } = await supabase.rpc("admin_toggle_site", { p_site_id: siteId });
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    await fetchSites();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Sites</h1>
          <p className="text-sm text-muted">Manage all registered sites</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative w-full sm:w-60">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
              className="block w-full rounded-xl border border-border bg-white pl-10 pr-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
              placeholder="Search sites..." />
          </div>
          <button onClick={() => setShowCreate(!showCreate)}
            className="rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-primary-dark transition-colors whitespace-nowrap">
            {showCreate ? "Cancel" : "Add Site"}
          </button>
        </div>
      </div>

      {error && (
        <Card>
          <p className="text-sm text-red-400 text-center py-3">{error}</p>
        </Card>
      )}

      {loading && (
        <Card>
          <p className="text-sm text-muted text-center py-8">Loading sites...</p>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface-elevated p-4">
          <p className="text-xs font-medium text-muted">Total Sites</p>
          <p className="mt-1 text-2xl font-bold">{sites.length}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface-elevated p-4">
          <p className="text-xs font-medium text-muted">Active</p>
          <p className="mt-1 text-2xl font-bold text-primary">{activeCount}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface-elevated p-4">
          <p className="text-xs font-medium text-muted">Inactive</p>
          <p className="mt-1 text-2xl font-bold text-red-400">{sites.length - activeCount}</p>
        </div>
      </div>

      {showCreate && (
        <Card>
          <h2 className="font-semibold text-sm mb-4">Create New Site</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium mb-1.5">Site Name *</label>
              <input type="text" value={newSite.site_name} onChange={(e) => setNewSite({ ...newSite, site_name: e.target.value })}
                className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
                placeholder="My Site" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">Domain *</label>
              <input type="text" value={newSite.domain} onChange={(e) => setNewSite({ ...newSite, domain: e.target.value })}
                className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
                placeholder="mysite.com" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3 mt-5">
            <div>
              <label className="block text-sm font-medium mb-1.5">Default Currency</label>
              <select value={newSite.default_currency} onChange={(e) => setNewSite({ ...newSite, default_currency: e.target.value })}
                className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors">
                <option value="USD">USD</option>
                <option value="PKR">PKR</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">PKR Rate</label>
              <input type="number" step="0.01" value={newSite.pkr_rate} onChange={(e) => setNewSite({ ...newSite, pkr_rate: e.target.value })}
                className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">Bonus %</label>
              <input type="number" value={newSite.bonus_percent} onChange={(e) => setNewSite({ ...newSite, bonus_percent: e.target.value })}
                className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors" />
            </div>
          </div>
          <button onClick={handleCreate} disabled={!newSite.site_name.trim() || !newSite.domain.trim()}
            className="mt-4 rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-white hover:bg-primary-dark disabled:opacity-40 transition-colors">
            Create Site
          </button>
        </Card>
      )}

      {!loading && filtered.length === 0 && (
        <Card>
          <p className="text-sm text-muted text-center py-8">No sites match your search.</p>
        </Card>
      )}

      {!loading && filtered.length > 0 && (
        <Card>
          <h2 className="font-semibold text-sm mb-4">All Sites</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <SortTh label="Name" sortKey="site_name" sort={sort} setSort={setSort} />
                  <SortTh label="Domain" sortKey="domain" sort={sort} setSort={setSort} />
                  <SortTh label="Status" sortKey="is_active" sort={sort} setSort={setSort} />
                  <SortTh label="Users" sortKey="total_users" sort={sort} setSort={setSort} />
                  <SortTh label="Staff" sortKey="total_staff" sort={sort} setSort={setSort} />
                  <SortTh label="Pending Dep." sortKey="pending_deposits" sort={sort} setSort={setSort} />
                  <SortTh label="Pending W/d." sortKey="pending_withdrawals" sort={sort} setSort={setSort} />
                  <SortTh label="Active Nums" sortKey="active_numbers" sort={sort} setSort={setSort} />
                  <SortTh label="Today Vol." sortKey="today_volume" sort={sort} setSort={setSort} />
                  <th className="pb-3 text-right font-medium text-muted text-xs uppercase tracking-wider">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginated.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 text-sm font-medium">{s.site_name}</td>
                    <td className="py-3 text-sm text-muted font-mono">{s.domain}</td>
                    <td className="py-3"><StatusBadge status={s.is_active ? "active" : "inactive"} /></td>
                    <td className="py-3 text-sm">{s.total_users}</td>
                    <td className="py-3 text-sm">{s.total_staff}</td>
                    <td className="py-3 text-sm">{s.pending_deposits}</td>
                    <td className="py-3 text-sm">{s.pending_withdrawals}</td>
                    <td className="py-3 text-sm">{s.active_numbers}</td>
                    <td className="py-3 text-sm font-medium">Rs.{Number(s.today_volume).toLocaleString()}</td>
                    <td className="py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button onClick={() => startEdit(s)}
                          className="rounded-lg bg-primary/10 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/20 transition-colors">
                          Edit
                        </button>
                        <button onClick={() => handleToggle(s.id)}
                          className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${s.is_active
                            ? "bg-red-500/10 text-red-400 hover:bg-red-500/20"
                            : "bg-primary/10 text-primary hover:bg-primary/20"
                            }`}>
                          {s.is_active ? "Deactivate" : "Activate"}
                        </button>
                      </div>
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

      {editingSite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setEditingSite(null)}>
          <div className="mx-4 w-full max-w-md rounded-2xl border border-border bg-background p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold">Edit Site</h2>
              <button onClick={() => setEditingSite(null)} className="p-1.5 rounded-lg hover:bg-surface transition-colors">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1.5">Site Name</label>
                <input type="text" value={editForm.site_name} onChange={(e) => setEditForm({ ...editForm, site_name: e.target.value })}
                  className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors"
                  placeholder={editingSite.site_name} />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">Domain</label>
                <input type="text" value={editForm.domain} onChange={(e) => setEditForm({ ...editForm, domain: e.target.value })}
                  className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors"
                  placeholder={editingSite.domain} />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setEditingSite(null)}
                className="rounded-xl border border-border px-4 py-2.5 text-sm font-medium hover:bg-surface transition-colors">
                Cancel
              </button>
              <button onClick={handleUpdate}
                className="rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-primary-dark transition-colors">
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

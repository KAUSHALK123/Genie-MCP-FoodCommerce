"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Plus, ShieldCheck, Users } from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { RequireAuthGuard } from "@/components/RequireAuthGuard";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import { SUPPORTED_CITY_OPTIONS } from "@/lib/cuisineMedia";

interface GroupSummary {
  id: string;
  name: string;
  city: string;
  role: "HOST" | "PARTICIPANT";
  status: "ACTIVE" | "CHECKED_OUT" | "CANCELLED";
  restaurant: { id: string; name: string; cuisine: string } | null;
  memberCount: number;
  itemCount: number;
  subtotalRupees: number;
  totalBudgetRupees: number;
  placedOrderId: string | null;
}

function GroupsHubInner() {
  const router = useRouter();
  const { session } = useAuth();
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  const [name, setName] = useState("Team Lunch Order");
  const [city, setCity] = useState(session?.addresses[0]?.city ?? "Bengaluru");
  const [totalBudget, setTotalBudget] = useState("1500");
  const [memberLimit, setMemberLimit] = useState("500");
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadGroups = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ groups: GroupSummary[] }>("/groups");
      setGroups(res.groups);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load group sessions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  useEffect(() => {
    if (session?.addresses[0]?.city) {
      setCity(session.addresses[0].city);
    }
  }, [session]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ group: { id: string } }>("/groups", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          city,
          totalBudgetRupees: Number(totalBudget),
          memberLimitRupees: memberLimit.trim() ? Number(memberLimit) : null,
        }),
      });
      router.push(`/groups/${res.group.id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not create group session.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF1E6] px-3 py-1 text-xs font-semibold text-[#C94A02]">
            <Users className="h-3.5 w-3.5" />
            Collaborative Group Ordering
          </span>
          <h1 className="mt-2 font-display text-3xl font-bold text-[#1C1917]">
            Order Together, Safely
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Share an expiring invitation link. Each participant enforces their own diet &amp;
            allergens while syncing live in PostgreSQL.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-2 rounded-xl bg-[#E85D04] px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#E85D04]/25 hover:bg-[#C94A02]"
        >
          <Plus className="h-4 w-4" />
          New Group Order
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-xs text-[#991B1B]">
          {errorMsg}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="editorial-card rounded-3xl p-6 space-y-4 border-[#E85D04]/30"
        >
          <h2 className="font-display text-xl font-bold text-[#1C1917]">
            Create Group Ordering Session
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="grp-name" className="block text-xs font-semibold text-[#1C1917]">
                Group Session Name
              </label>
              <input
                id="grp-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3.5 py-2 text-sm text-[#1C1917]"
              />
            </div>

            <div>
              <label htmlFor="grp-city" className="block text-xs font-semibold text-[#1C1917]">
                Delivery City
              </label>
              <select
                id="grp-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3.5 py-2 text-sm text-[#1C1917]"
              >
                {SUPPORTED_CITY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="grp-budget" className="block text-xs font-semibold text-[#1C1917]">
                Total Group Budget (₹)
              </label>
              <input
                id="grp-budget"
                type="number"
                min={100}
                required
                value={totalBudget}
                onChange={(e) => setTotalBudget(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3.5 py-2 text-sm text-[#1C1917]"
              />
            </div>

            <div>
              <label htmlFor="grp-limit" className="block text-xs font-semibold text-[#1C1917]">
                Optional Per-Member Cap (₹)
              </label>
              <input
                id="grp-limit"
                type="number"
                min={50}
                value={memberLimit}
                onChange={(e) => setMemberLimit(e.target.value)}
                placeholder="No per-member limit"
                className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3.5 py-2 text-sm text-[#1C1917]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-[#15803D]">
              <ShieldCheck className="h-4 w-4" />
              Host checkout authority &amp; isolated guest invite links enabled automatically.
            </span>
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-[#E85D04] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#C94A02] disabled:opacity-50"
            >
              {creating ? "Creating..." : "Launch Group Room"}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 animate-pulse">
          <div className="h-36 rounded-2xl bg-[#E5DDD0]/50" />
          <div className="h-36 rounded-2xl bg-[#E5DDD0]/50" />
        </div>
      ) : groups.length === 0 ? (
        <div className="editorial-card rounded-3xl p-10 text-center">
          <p className="font-display text-xl font-bold text-[#1C1917]">No group orders yet</p>
          <p className="mt-1.5 text-sm text-[#57534E]">
            Start a collaborative lunch or dinner room and invite teammates with a secure link.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {groups.map((g) => (
            <Link
              key={g.id}
              href={`/groups/${g.id}`}
              className="editorial-card flex flex-col justify-between rounded-2xl p-5 transition hover:-translate-y-0.5 hover:border-[#E85D04]/40"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-[#F3EDE3] px-2.5 py-0.5 text-[11px] font-semibold text-[#1C1917]">
                    {g.role} · {g.city}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      g.status === "CHECKED_OUT"
                        ? "bg-[#DCFCE7] text-[#15803D]"
                        : "bg-[#FFF1E6] text-[#C94A02]"
                    }`}
                  >
                    {g.status}
                  </span>
                </div>
                <h3 className="mt-2.5 font-display text-xl font-bold text-[#1C1917]">{g.name}</h3>
                <p className="mt-1 text-xs text-[#57534E]">
                  {g.restaurant
                    ? `${g.restaurant.name} (${g.restaurant.cuisine})`
                    : "Restaurant unlocked — first dish selects restaurant"}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[#E5DDD0] pt-3 text-xs">
                <span className="font-mono-code text-[#1C1917]">
                  {g.memberCount} members · ₹{g.subtotalRupees} / ₹{g.totalBudgetRupees}
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#E85D04]">
                  Open Room <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function GroupsPage() {
  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <AppNavbar />
      <RequireAuthGuard>
        <GroupsHubInner />
      </RequireAuthGuard>
    </div>
  );
}

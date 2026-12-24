"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Plus,
  Radio,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { RequireAuthGuard } from "@/components/RequireAuthGuard";
import { apiFetch } from "@/lib/api";
import { COMMON_ALLERGENS, DIET_OPTIONS } from "@/lib/cuisineMedia";
import type { DietType } from "@/lib/types";

interface GroupMemberView {
  id: string;
  displayName: string;
  role: "HOST" | "PARTICIPANT";
  diet: DietType;
  allergens: string[];
  spendingLimitRupees: number | null;
  isReady: boolean;
  subtotalRupees: number;
  isMe: boolean;
}

interface GroupItemView {
  id: string;
  memberId: string;
  memberName: string;
  isMine: boolean;
  isShared: boolean;
  dishId: string;
  dishName: string;
  vegType: string;
  unitPriceRupees: number;
  quantity: number;
  lineTotalRupees: number;
  safe: boolean;
  safetyIssues: string[];
}

interface GroupDetailView {
  id: string;
  name: string;
  city: string;
  deliveryLabel: string;
  status: "ACTIVE" | "CHECKED_OUT" | "CANCELLED";
  placedOrderId: string | null;
  isHost: boolean;
  restaurant: { id: string; name: string; cuisine: string; isOpen: boolean } | null;
  totalBudgetRupees: number;
  memberLimitRupees: number | null;
  subtotalRupees: number;
  deliveryFeeRupees: number;
  finalPayableRupees: number;
  remainingBudgetRupees: number;
  withinBudget: boolean;
  estimatedEtaMinutes: number | null;
  members: GroupMemberView[];
  items: GroupItemView[];
  invitations: Array<{ id: string; token: string; expiresAt: string }>;
}

interface SearchRestaurantItem {
  id: string;
  name: string;
  cuisine: string;
  sampleDishes: Array<{
    id: string;
    name: string;
    vegType: string;
    priceRupees: number;
    allergens: string[];
  }>;
}

function GroupRoomInner() {
  const params = useParams<{ id: string }>();
  const router = useRouter();

  const [group, setGroup] = useState<GroupDetailView | null>(null);
  const [loading, setLoading] = useState(true);
  const [liveSync, setLiveSync] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Dish browser state scoped to group city/restaurant
  const [query, setQuery] = useState("");
  const [catalog, setCatalog] = useState<SearchRestaurantItem[]>([]);
  const [isSharedAdd, setIsSharedAdd] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  // Host preview/checkout state
  const [previewConfId, setPreviewConfId] = useState<string | null>(null);
  const [previewTotal, setPreviewTotal] = useState<number>(0);
  const [requiresHighValue, setRequiresHighValue] = useState(false);
  const [highValueStage2, setHighValueStage2] = useState(false);

  const loadGroup = useCallback(async () => {
    try {
      const res = await apiFetch<{ group: GroupDetailView }>(`/groups/${params.id}`);
      setGroup(res.group);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load group room.");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  const loadCatalog = useCallback(
    async (g: GroupDetailView) => {
      try {
        if (g.restaurant) {
          const res = await apiFetch<{
            restaurant: { id: string; name: string; cuisine: string };
            dishes: SearchRestaurantItem["sampleDishes"];
          }>(
            `/restaurants/${g.restaurant.id}/menu?includeUnsafe=true&limit=25${query.trim() ? `&query=${encodeURIComponent(query.trim())}` : ""}`,
          );
          setCatalog([
            {
              id: res.restaurant.id,
              name: res.restaurant.name,
              cuisine: res.restaurant.cuisine,
              sampleDishes: res.dishes,
            },
          ]);
        } else {
          const res = await apiFetch<{ restaurants: SearchRestaurantItem[] }>(
            `/restaurants?city=${encodeURIComponent(g.city)}&limit=6${query.trim() ? `&query=${encodeURIComponent(query.trim())}` : ""}`,
          );
          setCatalog(res.restaurants);
        }
      } catch {
        // ignore catalog load failure
      }
    },
    [query],
  );

  useEffect(() => {
    void loadGroup();

    const es = new EventSource(`/api/backend/groups/${encodeURIComponent(params.id)}/stream`, {
      withCredentials: true,
    });
    es.onopen = () => setLiveSync(true);
    es.addEventListener("group_sync", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { group: GroupDetailView };
        if (data.group) setGroup(data.group);
        setLiveSync(true);
      } catch {
        // ignore parse error
      }
    });
    es.addEventListener("order_placed", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          group?: GroupDetailView;
          placedOrderId?: string;
        };
        if (data.group) setGroup(data.group);
      } catch {
        // ignore
      }
    });
    es.onerror = () => setLiveSync(false);
    return () => es.close();
  }, [params.id, loadGroup]);

  useEffect(() => {
    if (group && group.status === "ACTIVE") {
      void loadCatalog(group);
    }
  }, [group?.id, group?.restaurant?.id, group?.status, loadCatalog]);

  const myMember = group?.members.find((m) => m.isMe);
  const activeInvite = group?.invitations[0];
  const inviteUrl =
    typeof window !== "undefined" && activeInvite
      ? `${window.location.origin}/groups/join/${activeInvite.token}`
      : "";

  const copyInviteLink = () => {
    if (!inviteUrl) return;
    void navigator.clipboard.writeText(inviteUrl);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 1800);
  };

  const handleToggleReady = async () => {
    if (!myMember || !group) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ group: GroupDetailView }>(`/groups/${group.id}/member`, {
        method: "PATCH",
        body: JSON.stringify({ isReady: !myMember.isReady }),
      });
      setGroup(res.group);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not update ready state.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleUpdateDiet = async (diet: DietType, allergens: string[]) => {
    if (!group) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ group: GroupDetailView }>(`/groups/${group.id}/member`, {
        method: "PATCH",
        body: JSON.stringify({ diet, allergens }),
      });
      setGroup(res.group);
      setPreviewConfId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not update restrictions.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddDish = async (dishId: string) => {
    if (!group) return;
    setBusyAction(true);
    setErrorMsg(null);
    setPreviewConfId(null);
    try {
      const res = await apiFetch<{ group: GroupDetailView }>(`/groups/${group.id}/items`, {
        method: "POST",
        body: JSON.stringify({ dish_id: dishId, quantity: 1, is_shared: isSharedAdd }),
      });
      setGroup(res.group);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not add dish to group cart.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleUpdateQty = async (itemId: string, quantity: number) => {
    if (!group) return;
    setBusyAction(true);
    setErrorMsg(null);
    setPreviewConfId(null);
    try {
      const res =
        quantity <= 0
          ? await apiFetch<{ group: GroupDetailView }>(`/groups/${group.id}/items/${itemId}`, {
              method: "DELETE",
            })
          : await apiFetch<{ group: GroupDetailView }>(`/groups/${group.id}/items/${itemId}`, {
              method: "PATCH",
              body: JSON.stringify({ quantity }),
            });
      setGroup(res.group);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not update item.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleRotateInvite = async () => {
    if (!group) return;
    setBusyAction(true);
    try {
      await apiFetch(`/groups/${group.id}/invitations/rotate`, { method: "POST" });
      await loadGroup();
    } finally {
      setBusyAction(false);
    }
  };

  const handleHostPreview = async () => {
    if (!group) return;
    setBusyAction(true);
    setErrorMsg(null);
    setHighValueStage2(false);
    try {
      const prev = await apiFetch<{
        confirmation_id: string;
        requires_high_value_confirmation: boolean;
        total_rupees: number;
      }>(`/groups/${group.id}/preview`, { method: "POST" });
      setPreviewConfId(prev.confirmation_id);
      setRequiresHighValue(prev.requires_high_value_confirmation);
      setPreviewTotal(prev.total_rupees);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Group preview blocked.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleHostPlace = async () => {
    if (!group || !previewConfId) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{
        status: "placed" | "awaiting_high_value_confirmation";
        order?: { order_id: string };
      }>(`/groups/${group.id}/place`, {
        method: "POST",
        body: JSON.stringify({
          confirmation_id: previewConfId,
          high_value_confirmed: highValueStage2,
        }),
      });
      if (res.status === "awaiting_high_value_confirmation") {
        setHighValueStage2(true);
      } else if (res.order) {
        router.push(`/orders/${res.order.order_id}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not place group order.");
    } finally {
      setBusyAction(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 animate-pulse space-y-4">
        <div className="h-32 rounded-3xl bg-[#E5DDD0]/50" />
        <div className="h-64 rounded-3xl bg-[#E5DDD0]/40" />
      </div>
    );
  }

  if (!group) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="rounded-2xl border border-[#FECACA] bg-[#FEE2E2] p-6 text-sm text-[#991B1B]">
          {errorMsg ?? "Group order session not found."}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      {/* Header Banner */}
      <div className="editorial-card rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF1E6] px-2.5 py-0.5 text-xs font-semibold text-[#C94A02]">
                <Users className="h-3.5 w-3.5" />
                {group.isHost ? "You are Host" : "Participant"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-xs font-semibold text-[#15803D]">
                <Radio className="h-3 w-3" />
                {liveSync ? "Live SSE Synced" : "Connecting..."}
              </span>
              <span className="font-mono-code rounded-full bg-[#F3EDE3] px-2.5 py-0.5 text-xs text-[#1C1917]">
                {group.city} · {group.status}
              </span>
            </div>
            <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-[#1C1917]">
              {group.name}
            </h1>
            <p className="mt-1 text-xs text-[#57534E]">
              {group.restaurant
                ? `Locked to ${group.restaurant.name} (${group.restaurant.cuisine})`
                : `Any open restaurant in ${group.city} — first added dish locks the kitchen`}
            </p>
          </div>

          {group.placedOrderId && (
            <Link
              href={`/orders/${group.placedOrderId}`}
              className="rounded-xl bg-[#15803D] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#166534]"
            >
              Track Placed Group Order ({group.placedOrderId})
            </Link>
          )}
        </div>

        {/* Host Invite Link Bar */}
        {group.isHost && group.status === "ACTIVE" && activeInvite && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E5DDD0] bg-[#FAF7F2] px-3.5 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                Shareable Invitation Link (Zero Host Credentials Exposed)
              </p>
              <p className="font-mono-code truncate text-xs text-[#1C1917]">{inviteUrl}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={copyInviteLink}
                className="inline-flex items-center gap-1 rounded-xl bg-[#1C1917] px-3 py-1.5 text-xs font-semibold text-white"
              >
                {copiedInvite ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedInvite ? "Copied" : "Copy Link"}
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleRotateInvite()}
                title="Revoke current invite & rotate token"
                className="inline-flex items-center gap-1 rounded-xl border border-[#E5DDD0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#57534E] hover:text-[#DC2626]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Rotate
              </button>
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-xs font-medium text-[#991B1B]">
          {errorMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Members & My Restrictions + Shared Catalog */}
        <div className="space-y-6 lg:col-span-7">
          {/* Participants & My Safety Settings */}
          <div className="editorial-card rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[#1C1917]">
                Group Members ({group.members.length})
              </h2>
              {myMember && group.status === "ACTIVE" && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleToggleReady()}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    myMember.isReady
                      ? "bg-[#DCFCE7] text-[#15803D]"
                      : "border border-[#E5DDD0] bg-[#FAF7F2] text-[#1C1917] hover:border-[#E85D04]/40"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {myMember.isReady ? "Marked Ready" : "Mark Myself Ready"}
                </button>
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {group.members.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-2xl border p-3 text-xs ${
                    m.isMe ? "border-[#E85D04]/40 bg-[#FFFDF9]" : "border-[#E5DDD0] bg-[#FAF7F2]/70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#1C1917]">
                      {m.displayName} {m.isMe && "(You)"}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        m.isReady ? "bg-[#DCFCE7] text-[#15803D]" : "bg-[#F3EDE3] text-[#57534E]"
                      }`}
                    >
                      {m.isReady ? "Ready" : m.role}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#57534E]">
                    Diet: <strong className="text-[#1C1917]">{m.diet}</strong> · Allergens:{" "}
                    <strong className="text-[#1C1917]">
                      {m.allergens.length > 0 ? m.allergens.join(", ") : "None"}
                    </strong>
                  </p>
                  <p className="font-mono-code mt-1 text-[11px] font-semibold text-[#1C1917]">
                    Share: ₹{m.subtotalRupees}
                    {m.spendingLimitRupees != null ? ` / ₹${m.spendingLimitRupees}` : ""}
                  </p>
                </div>
              ))}
            </div>

            {myMember && group.status === "ACTIVE" && (
              <div className="border-t border-[#E5DDD0] pt-3 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#57534E]">
                  Your Individual Dietary &amp; Declared Allergen Rules
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {DIET_OPTIONS.map((d) => (
                    <button
                      key={d.value}
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleUpdateDiet(d.value, myMember.allergens)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                        myMember.diet === d.value
                          ? "bg-[#1C1917] text-white"
                          : "border border-[#E5DDD0] bg-[#FAF7F2] text-[#57534E]"
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {COMMON_ALLERGENS.map((al) => {
                    const active = myMember.allergens.includes(al.id);
                    return (
                      <button
                        key={al.id}
                        type="button"
                        disabled={busyAction}
                        onClick={() => {
                          const next = active
                            ? myMember.allergens.filter((x) => x !== al.id)
                            : [...myMember.allergens, al.id];
                          void handleUpdateDiet(myMember.diet, next);
                        }}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          active
                            ? "bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA]"
                            : "bg-[#F3EDE3] text-[#57534E]"
                        }`}
                      >
                        {al.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Add Dishes to Group Cart */}
          {group.status === "ACTIVE" && (
            <div className="editorial-card rounded-3xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#1C1917]">
                  Add Dishes ({group.city})
                </h2>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1C1917]">
                  <input
                    type="checkbox"
                    checked={isSharedAdd}
                    onChange={(e) => setIsSharedAdd(e.target.checked)}
                    className="accent-[#E85D04]"
                  />
                  Mark as Shared Dish (checks ALL members)
                </label>
              </div>

              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search dish or restaurant..."
                className="w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3.5 py-2 text-xs text-[#1C1917]"
              />

              <div className="space-y-4 max-h-96 overflow-y-auto pr-1">
                {catalog.map((rest) => (
                  <div key={rest.id} className="space-y-2">
                    <p className="text-xs font-bold text-[#57534E]">
                      {rest.name} · {rest.cuisine}
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {rest.sampleDishes.slice(0, 6).map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] p-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#1C1917]">{d.name}</p>
                            <p className="text-[10px] text-[#57534E]">
                              {d.vegType} · ₹{d.priceRupees}
                              {d.allergens.length > 0 ? ` · ${d.allergens.join(",")}` : ""}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => void handleAddDish(d.id)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#E85D04] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#C94A02] disabled:opacity-50"
                          >
                            <Plus className="h-3 w-3" /> Add
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Shared Cart, Budget & Host-Only Checkout */}
        <div className="lg:col-span-5">
          <div className="editorial-card sticky top-20 rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5DDD0] pb-3">
              <h2 className="font-display text-xl font-bold text-[#1C1917]">Group Cart</h2>
              <span className="font-mono-code text-xs font-semibold text-[#57534E]">
                {group.items.reduce((s, i) => s + i.quantity, 0)} items
              </span>
            </div>

            {group.items.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#57534E]">
                Group cart is empty. Add your dish from the list!
              </p>
            ) : (
              <ul className="divide-y divide-[#E5DDD0]/70 max-h-80 overflow-y-auto">
                {group.items.map((it) => (
                  <li key={it.id} className="py-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#1C1917]">
                          {it.dishName}{" "}
                          {it.isShared && (
                            <span className="ml-1 rounded bg-[#E0F2FE] px-1.5 py-0.5 text-[10px] font-semibold text-[#0369A1]">
                              Shared
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-[#57534E]">
                          For: <strong>{it.memberName}</strong> · ₹{it.unitPriceRupees} each
                        </p>
                        {!it.safe && (
                          <p className="mt-1 text-[11px] font-semibold text-[#DC2626]">
                            {it.safetyIssues.join(" ")}
                          </p>
                        )}
                      </div>
                      <span className="font-mono-code font-bold text-[#1C1917]">
                        ₹{it.lineTotalRupees}
                      </span>
                    </div>

                    {it.isMine && group.status === "ACTIVE" && (
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleUpdateQty(it.id, it.quantity - 1)}
                          className="rounded-lg border border-[#E5DDD0] px-2 py-0.5 font-mono-code"
                        >
                          -
                        </button>
                        <span className="font-mono-code font-semibold">{it.quantity}</span>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleUpdateQty(it.id, it.quantity + 1)}
                          className="rounded-lg border border-[#E5DDD0] px-2 py-0.5 font-mono-code"
                        >
                          +
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleUpdateQty(it.id, 0)}
                          className="ml-auto text-[#DC2626]"
                          aria-label={`Remove ${it.dishName}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {/* Totals & Group Budget */}
            <div className="space-y-1.5 rounded-2xl bg-[#F3EDE3]/70 p-3.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#57534E]">Group Budget Ceiling</span>
                <span className="font-mono-code font-semibold">₹{group.totalBudgetRupees}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#57534E]">Subtotal / Delivery Fee</span>
                <span className="font-mono-code">
                  ₹{group.subtotalRupees} + ₹{group.deliveryFeeRupees}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#E5DDD0] pt-1.5 text-sm font-bold text-[#1C1917]">
                <span>Final Payable</span>
                <span className="font-mono-code">₹{group.finalPayableRupees}</span>
              </div>
              <div className="flex justify-between text-[11px]">
                <span className="text-[#57534E]">Remaining Group Budget</span>
                <span
                  className={`font-mono-code font-semibold ${
                    group.withinBudget ? "text-[#15803D]" : "text-[#DC2626]"
                  }`}
                >
                  ₹{group.remainingBudgetRupees}
                </span>
              </div>
            </div>

            {/* Host-Only Checkout Controls */}
            {group.status === "ACTIVE" && (
              <div className="space-y-2.5">
                {group.isHost ? (
                  <>
                    {!previewConfId ? (
                      <button
                        type="button"
                        disabled={busyAction || group.items.length === 0}
                        onClick={() => void handleHostPreview()}
                        className="w-full rounded-xl bg-[#E85D04] px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-[#E85D04]/25 hover:bg-[#C94A02] disabled:opacity-45"
                      >
                        Validate All Members &amp; Preview Order
                      </button>
                    ) : (
                      <div className="rounded-2xl border border-[#E85D04]/40 bg-[#FFF1E6]/60 p-3.5 space-y-2.5 text-xs">
                        <div className="flex items-center gap-1.5 font-semibold text-[#15803D]">
                          <ShieldCheck className="h-4 w-4" />
                          All members&apos; diets, declared allergens &amp; budgets validated (₹
                          {previewTotal})
                        </div>
                        {requiresHighValue && (
                          <div className="flex items-start gap-2 rounded-xl border border-[#D97706] bg-[#FEF3C7] p-2.5 text-[#92400E]">
                            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                            <span>
                              {highValueStage2
                                ? "Second confirmation required (> ₹2,000). Click below to confirm placement."
                                : "Group total exceeds ₹2,000 — two clicks required."}
                            </span>
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleHostPlace()}
                          className="w-full rounded-xl bg-[#15803D] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
                        >
                          {highValueStage2
                            ? `Confirm High-Value Group Order (₹${previewTotal})`
                            : `Place Group Order (₹${previewTotal})`}
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="rounded-xl bg-[#F3EDE3] px-3.5 py-2.5 text-center text-xs text-[#57534E]">
                    Only the group host can trigger final checkout.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function GroupRoomPage() {
  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <AppNavbar />
      <RequireAuthGuard>
        <GroupRoomInner />
      </RequireAuthGuard>
    </div>
  );
}

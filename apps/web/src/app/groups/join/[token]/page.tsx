"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowRight, ShieldCheck, Users } from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import { COMMON_ALLERGENS, DIET_OPTIONS } from "@/lib/cuisineMedia";
import type { DietType } from "@/lib/types";

interface InvitePreview {
  groupId: string;
  name: string;
  city: string;
  status: string;
  restaurant: { id: string; name: string; cuisine: string } | null;
  totalBudgetRupees: number;
  memberLimitRupees: number | null;
  memberCount: number;
  expiresAt: string;
}

export default function JoinGroupPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const { session, refreshAuth } = useAuth();

  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    void apiFetch<{ invitation: InvitePreview }>(
      `/groups/invite/${encodeURIComponent(params.token)}`,
    )
      .then((res) => setInvite(res.invitation))
      .catch((err) => setErrorMsg(err instanceof Error ? err.message : "Invitation invalid."))
      .finally(() => setLoading(false));
  }, [params.token]);

  useEffect(() => {
    if (session) {
      setDisplayName(session.user.name);
      setDiet(session.profile.diet);
      setAllergens(session.profile.allergens);
    }
  }, [session]);

  const toggleAllergen = (id: string) => {
    setAllergens((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleJoinAuthenticated = async () => {
    if (!invite) return;
    setJoining(true);
    setErrorMsg(null);
    try {
      await apiFetch(`/groups/join/${encodeURIComponent(params.token)}`, {
        method: "POST",
        body: JSON.stringify({
          displayName: displayName.trim() || undefined,
          diet,
          allergens,
        }),
      });
      router.push(`/groups/${invite.groupId}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not join group.");
    } finally {
      setJoining(false);
    }
  };

  const handleJoinAsIsolatedGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite) return;
    setJoining(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ group: { id: string } }>(
        `/groups/join/${encodeURIComponent(params.token)}/guest`,
        {
          method: "POST",
          body: JSON.stringify({
            displayName: displayName.trim(),
            diet,
            allergens,
          }),
        },
      );
      await refreshAuth();
      router.push(`/groups/${res.group.id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not join as guest participant.");
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <AppNavbar />
      <div className="mx-auto max-w-xl px-4 py-10 sm:px-6">
        {loading ? (
          <div className="h-64 rounded-3xl bg-[#E5DDD0]/50 animate-pulse" />
        ) : !invite ? (
          <div className="editorial-card rounded-3xl p-8 text-center">
            <h1 className="font-display text-2xl font-bold text-[#1C1917]">
              Invitation Unavailable
            </h1>
            <p className="mt-2 text-sm text-[#DC2626]">{errorMsg ?? "Invalid or expired link."}</p>
            <Link
              href="/"
              className="mt-5 inline-flex rounded-xl bg-[#E85D04] px-5 py-2.5 text-sm font-semibold text-white"
            >
              Return Home
            </Link>
          </div>
        ) : (
          <div className="editorial-card rounded-3xl p-6 sm:p-8 space-y-5">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF1E6] px-3 py-1 text-xs font-semibold text-[#C94A02]">
                <Users className="h-3.5 w-3.5" />
                Group Food Order Invitation
              </span>
              <h1 className="mt-3 font-display text-2xl font-bold text-[#1C1917]">{invite.name}</h1>
              <p className="mt-1 text-xs text-[#57534E]">
                City: <strong>{invite.city}</strong> · {invite.memberCount} current member(s) ·
                Group Cap: <strong>₹{invite.totalBudgetRupees}</strong>
                {invite.memberLimitRupees ? ` (₹${invite.memberLimitRupees}/person)` : ""}
              </p>
              {invite.restaurant && (
                <p className="mt-1 text-xs text-[#15803D]">
                  Kitchen: {invite.restaurant.name} ({invite.restaurant.cuisine})
                </p>
              )}
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-3.5 py-2.5 text-xs text-[#991B1B]">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleJoinAsIsolatedGuest} className="space-y-4">
              {!session && (
                <div>
                  <label htmlFor="jg-name" className="block text-xs font-semibold text-[#1C1917]">
                    Your Display Name
                  </label>
                  <input
                    id="jg-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Priya Sharma"
                    className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3.5 py-2 text-sm text-[#1C1917]"
                  />
                </div>
              )}

              <div>
                <p className="text-xs font-semibold text-[#1C1917]">Your Dietary Preference</p>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {DIET_OPTIONS.map((d) => (
                    <button
                      key={d.value}
                      type="button"
                      onClick={() => setDiet(d.value)}
                      className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                        diet === d.value
                          ? "bg-[#1C1917] text-white"
                          : "border border-[#E5DDD0] bg-[#FAF7F2] text-[#57534E]"
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-[#1C1917]">Your Declared Allergens</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {COMMON_ALLERGENS.map((al) => {
                    const active = allergens.includes(al.id);
                    return (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() => toggleAllergen(al.id)}
                        className={`rounded-full px-3 py-1 text-xs font-medium ${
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

              <div className="flex items-center gap-2 rounded-xl bg-[#DCFCE7]/50 p-3 text-[11px] text-[#15803D]">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                Creates an isolated participant session with HttpOnly cookies—never shares host
                credentials.
              </div>

              {session ? (
                <button
                  type="button"
                  disabled={joining}
                  onClick={() => void handleJoinAuthenticated()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E85D04] px-4 py-3 text-sm font-semibold text-white hover:bg-[#C94A02] disabled:opacity-50"
                >
                  {joining ? "Joining..." : `Join as ${session.user.name}`}
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={joining}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E85D04] px-4 py-3 text-sm font-semibold text-white hover:bg-[#C94A02] disabled:opacity-50"
                >
                  {joining ? "Creating Isolated Guest Session..." : "Join Group as Guest"}
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

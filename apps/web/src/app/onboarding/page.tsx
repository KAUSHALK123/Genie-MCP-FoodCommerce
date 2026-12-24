"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, ShieldAlert } from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { RequireAuthGuard } from "@/components/RequireAuthGuard";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import { COMMON_ALLERGENS, DIET_OPTIONS, SUPPORTED_CITY_OPTIONS } from "@/lib/cuisineMedia";
import type { DietType } from "@/lib/types";

function OnboardingInner() {
  const router = useRouter();
  const { session, refreshAuth } = useAuth();

  const [name, setName] = useState("");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState("500");
  const [city, setCity] = useState("Bengaluru");
  const [addressLine, setAddressLine] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    setName(session.user.name);
    setDiet(session.profile.diet);
    setAllergens(session.profile.allergens);
    const b =
      session.profile.defaultBudgetPaise != null
        ? Math.round(session.profile.defaultBudgetPaise / 100)
        : 500;
    setBudget(String(b));
    const defAddr = session.addresses.find((a) => a.isDefault) ?? session.addresses[0];
    if (defAddr) {
      setCity(defAddr.city);
      setAddressLine(defAddr.addressLine);
    }
  }, [session]);

  const toggleAllergen = (id: string) => {
    setAllergens((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const budgetNum = Number(budget);
      await apiFetch("/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: name.trim(),
          diet,
          allergens,
          defaultBudgetRupees:
            Number.isFinite(budgetNum) && budgetNum > 0 ? Math.round(budgetNum) : null,
        }),
      });

      const defAddr = session?.addresses.find((a) => a.isDefault) ?? session?.addresses[0];
      if (defAddr && addressLine.trim().length >= 3) {
        await apiFetch(`/addresses/${defAddr.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            city,
            addressLine: addressLine.trim(),
          }),
        });
      }

      await refreshAuth();
      router.push("/chat");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save onboarding settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <div className="editorial-card rounded-3xl p-6 sm:p-8">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF1E6] px-3 py-1 text-xs font-semibold text-[#C94A02]">
          Step 1 of 1 · Personalize Genie Safety Profile
        </span>
        <h1 className="mt-3 font-display text-2xl font-bold text-[#1C1917]">
          Confirm your preferences before ordering
        </h1>
        <p className="mt-1 text-sm text-[#57534E]">
          Genie applies these constraints automatically across search, cart, and checkout tools.
        </p>

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEE2E2] p-3 text-xs text-[#991B1B]">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSave} className="mt-6 space-y-5">
          <div>
            <label htmlFor="ob-name" className="block text-xs font-semibold text-[#1C1917]">
              Display Name
            </label>
            <input
              id="ob-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <p className="text-xs font-semibold text-[#1C1917]">Dietary Restriction</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {DIET_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDiet(opt.value as DietType)}
                  className={`rounded-xl border p-3 text-left transition ${
                    diet === opt.value
                      ? "border-[#E85D04] bg-[#FFF1E6]"
                      : "border-[#E5DDD0] bg-[#FFFDF9] hover:bg-[#F3EDE3]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#1C1917]">{opt.label}</span>
                    {diet === opt.value && <CheckCircle2 className="h-4 w-4 text-[#E85D04]" />}
                  </div>
                  <p className="mt-0.5 text-xs text-[#57534E]">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-[#1C1917]">Declared Allergens</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {COMMON_ALLERGENS.map((a) => {
                const active = allergens.includes(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => toggleAllergen(a.id)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
                      active
                        ? "border-[#DC2626] bg-[#FEE2E2] text-[#991B1B]"
                        : "border-[#E5DDD0] bg-[#FFFDF9] text-[#57534E]"
                    }`}
                  >
                    {a.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-2.5 flex items-start gap-2 rounded-xl bg-[#FEF3C7]/70 p-2.5 text-xs text-[#92400E]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Checks declared dataset ingredients only — not a medical guarantee against kitchen
                cross-contamination.
              </span>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ob-city" className="block text-xs font-semibold text-[#1C1917]">
                Primary City
              </label>
              <select
                id="ob-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm"
              >
                {SUPPORTED_CITY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ob-budget" className="block text-xs font-semibold text-[#1C1917]">
                Default Order Budget (₹)
              </label>
              <input
                id="ob-budget"
                type="number"
                min={50}
                max={100000}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="font-mono-code mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ob-addr" className="block text-xs font-semibold text-[#1C1917]">
              Default Delivery Address
            </label>
            <input
              id="ob-addr"
              value={addressLine}
              onChange={(e) => setAddressLine(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E85D04] py-3 text-sm font-semibold text-white shadow-sm shadow-[#E85D04]/25 hover:bg-[#C94A02] disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save & Open Genie Workspace"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <AppNavbar />
      <RequireAuthGuard>
        <OnboardingInner />
      </RequireAuthGuard>
    </div>
  );
}

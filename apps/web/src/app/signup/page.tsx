"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { TwiggyLogo } from "@/components/BrandMark";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { COMMON_ALLERGENS, DIET_OPTIONS, SUPPORTED_CITY_OPTIONS } from "@/lib/cuisineMedia";
import type { DietType } from "@/lib/types";

function SignupFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get("next") || "/onboarding";
  const { signup } = useAuth();
  const { refreshCart } = useCart();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [addressLine, setAddressLine] = useState("");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState("500");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const toggleAllergen = (id: string) => {
    setAllergens((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const budgetNum = Number(budget);
      await signup({
        name,
        email,
        password,
        city,
        addressLine: addressLine.trim() || undefined,
        diet,
        allergens,
        defaultBudgetRupees:
          Number.isFinite(budgetNum) && budgetNum > 0 ? Math.round(budgetNum) : null,
      });
      await refreshCart();
      router.push(nextUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not create account.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <div className="editorial-card rounded-3xl p-6 sm:p-8">
        <TwiggyLogo href="/" />
        <h1 className="mt-5 font-display text-2xl font-bold text-[#1C1917]">
          Create your Twiggy account
        </h1>
        <p className="mt-1 text-sm text-[#57534E]">
          Your dietary rules, allergens, and budget are enforced server-side across every search and
          order.
        </p>

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="su-name" className="block text-xs font-semibold text-[#1C1917]">
                Full Name
              </label>
              <input
                id="su-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Sharma"
                className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm text-[#1C1917]"
              />
            </div>
            <div>
              <label htmlFor="su-email" className="block text-xs font-semibold text-[#1C1917]">
                Email Address
              </label>
              <input
                id="su-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="aarav@example.com"
                className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm text-[#1C1917]"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="su-password" className="block text-xs font-semibold text-[#1C1917]">
                Password (min 8 chars)
              </label>
              <input
                id="su-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="StrongPassword123"
                className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm text-[#1C1917]"
              />
            </div>
            <div>
              <label htmlFor="su-city" className="block text-xs font-semibold text-[#1C1917]">
                City
              </label>
              <select
                id="su-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm text-[#1C1917]"
              >
                {SUPPORTED_CITY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="su-addr" className="block text-xs font-semibold text-[#1C1917]">
              Delivery Address (optional — city default used if omitted)
            </label>
            <input
              id="su-addr"
              type="text"
              value={addressLine}
              onChange={(e) => setAddressLine(e.target.value)}
              placeholder="100 Feet Road, Indiranagar"
              className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm text-[#1C1917]"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="su-diet" className="block text-xs font-semibold text-[#1C1917]">
                Dietary Preference
              </label>
              <select
                id="su-diet"
                value={diet}
                onChange={(e) => setDiet(e.target.value as DietType)}
                className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm text-[#1C1917]"
              >
                {DIET_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="su-budget" className="block text-xs font-semibold text-[#1C1917]">
                Default Budget (₹)
              </label>
              <input
                id="su-budget"
                type="number"
                min={50}
                max={100000}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="font-mono-code mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2.5 text-sm text-[#1C1917]"
              />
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
                    className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? "border-[#DC2626] bg-[#FEE2E2] text-[#991B1B]"
                        : "border-[#E5DDD0] bg-[#FFFDF9] text-[#57534E] hover:bg-[#F3EDE3]"
                    }`}
                  >
                    {a.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-[#57534E]">
              Allergy checks filter declared dataset ingredients only and cannot guarantee absence
              of real-world kitchen cross-contamination.
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E85D04] py-3 text-sm font-semibold text-white shadow-sm shadow-[#E85D04]/25 transition hover:bg-[#C94A02] disabled:opacity-50"
          >
            {submitting ? "Creating account..." : "Create Account & Continue"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[#57534E]">
          Already registered?{" "}
          <Link href="/login" className="font-semibold text-[#E85D04] hover:underline">
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <AppNavbar />
      <Suspense fallback={<div className="p-8 text-center text-sm">Loading signup...</div>}>
        <SignupFormInner />
      </Suspense>
    </div>
  );
}

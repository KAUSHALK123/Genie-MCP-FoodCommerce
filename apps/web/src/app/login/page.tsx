"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Lock, Mail, Sparkles } from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { TwiggyLogo } from "@/components/BrandMark";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { COMMON_ALLERGENS, DIET_OPTIONS, SUPPORTED_CITY_OPTIONS } from "@/lib/cuisineMedia";
import type { DietType } from "@/lib/types";

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get("next") || "/chat";
  const { login, startDemoSession } = useAuth();
  const { refreshCart } = useCart();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Quick isolated evaluator demo controls
  const [demoCity, setDemoCity] = useState("Bengaluru");
  const [demoDiet, setDemoDiet] = useState<DietType>("veg");
  const [demoAllergens, setDemoAllergens] = useState<string[]>(["peanut"]);
  const [demoBudget, setDemoBudget] = useState("500");
  const [demoLoading, setDemoLoading] = useState(false);

  const toggleAllergen = (id: string) => {
    setDemoAllergens((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await login(email, password);
      await refreshCart();
      router.push(nextUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Invalid email or password.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    setErrorMsg(null);
    setDemoLoading(true);
    try {
      const budgetNum = Number(demoBudget);
      await startDemoSession({
        diet: demoDiet,
        allergens: demoAllergens,
        city: demoCity,
        budget: Number.isFinite(budgetNum) && budgetNum > 0 ? budgetNum : undefined,
      });
      await refreshCart();
      router.push(nextUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not launch evaluator demo.");
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12">
      {/* Standard Account Login */}
      <div className="editorial-card rounded-3xl p-6 sm:p-8 lg:col-span-6">
        <TwiggyLogo href="/" />
        <h1 className="mt-5 font-display text-2xl font-bold text-[#1C1917]">Welcome back</h1>
        <p className="mt-1 text-sm text-[#57534E]">
          Sign in to continue your saved conversations, cart, and order history.
        </p>

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleLogin} className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-xs font-semibold text-[#1C1917]">
              Email Address
            </label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#57534E]" />
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] py-2.5 pr-3 pl-9 text-sm text-[#1C1917] focus:border-[#E85D04] focus:outline-none focus:ring-2 focus:ring-[#E85D04]/25"
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold text-[#1C1917]">
              Password
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#57534E]" />
              <input
                id="login-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] py-2.5 pr-3 pl-9 text-sm text-[#1C1917] focus:border-[#E85D04] focus:outline-none focus:ring-2 focus:ring-[#E85D04]/25"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E85D04] py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#E85D04]/25 transition hover:bg-[#C94A02] disabled:opacity-50"
          >
            {submitting ? "Signing in..." : "Sign in"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[#57534E]">
          New to Twiggy?{" "}
          <Link
            href={`/signup?next=${encodeURIComponent(nextUrl)}`}
            className="font-semibold text-[#E85D04] hover:underline"
          >
            Create an account
          </Link>
        </p>
      </div>

      {/* Quick Isolated Evaluator Demo Login (POST /api/eval/token) */}
      <div className="glass-panel rounded-3xl p-6 sm:p-8 lg:col-span-6">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF1E6] px-3 py-1 text-xs font-semibold text-[#C94A02]">
          <Sparkles className="h-3.5 w-3.5" />
          Instant Isolated Evaluator Session
        </div>
        <h2 className="mt-3 font-display text-xl font-bold text-[#1C1917]">
          Quick Demo Login (Fresh User)
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
          Mints a brand-new isolated user via{" "}
          <code className="font-mono-code">POST /api/eval/token</code> stored strictly in an{" "}
          <code className="font-mono-code">HttpOnly</code> cookie—each click creates a separate user
          with zero shared cart or history.
        </p>

        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="demo-city" className="block text-xs font-semibold text-[#1C1917]">
                City
              </label>
              <select
                id="demo-city"
                value={demoCity}
                onChange={(e) => setDemoCity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-3 py-2 text-sm text-[#1C1917]"
              >
                {SUPPORTED_CITY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="demo-diet" className="block text-xs font-semibold text-[#1C1917]">
                Diet
              </label>
              <select
                id="demo-diet"
                value={demoDiet}
                onChange={(e) => setDemoDiet(e.target.value as DietType)}
                className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-3 py-2 text-sm text-[#1C1917]"
              >
                {DIET_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="demo-budget" className="block text-xs font-semibold text-[#1C1917]">
              Default Budget (₹)
            </label>
            <input
              id="demo-budget"
              type="number"
              min={50}
              max={100000}
              value={demoBudget}
              onChange={(e) => setDemoBudget(e.target.value)}
              className="font-mono-code mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-3 py-2 text-sm text-[#1C1917]"
            />
          </div>

          <div>
            <p className="text-xs font-semibold text-[#1C1917]">Declared Allergens</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {COMMON_ALLERGENS.map((a) => {
                const active = demoAllergens.includes(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => toggleAllergen(a.id)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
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
          </div>

          <button
            type="button"
            disabled={demoLoading}
            onClick={handleDemoLogin}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#E85D04] bg-[#FFF1E6] py-2.5 text-sm font-semibold text-[#C94A02] transition hover:bg-[#E85D04] hover:text-white disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {demoLoading ? "Creating isolated session..." : "Launch Fresh Demo Session"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <AppNavbar />
      <Suspense
        fallback={
          <div className="mx-auto max-w-5xl px-4 py-12 text-sm text-[#57534E]">
            Loading login...
          </div>
        }
      >
        <LoginFormInner />
      </Suspense>
    </div>
  );
}

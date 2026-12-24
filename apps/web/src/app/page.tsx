"use client";

import React, { useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useScroll, useTransform } from "framer-motion";
import {
  ArrowRight,
  Clock,
  Code2,
  Flame,
  Lock,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { GenieIcon } from "@/components/BrandMark";
import { useAuth } from "@/contexts/AuthContext";

const SAMPLE_PROMPTS = [
  "Spicy food under ₹300",
  "Vegetarian food without peanuts",
  "Jain dinner within 30 minutes",
  "Find me affordable biryani",
];

const FEATURE_CARDS = [
  {
    icon: Sparkles,
    title: "Natural-Language Ordering",
    desc: "Ask for cravings, spice levels, or multi-turn swaps like 'make it two'—Genie executes over real remote MCP tools.",
  },
  {
    icon: ShieldCheck,
    title: "Deterministic Guardrails",
    desc: "Veg, Jain, Eggetarian, Non-Veg, and 7 normalized allergens are enforced in TypeScript + Postgres transactions—never prompts alone.",
  },
  {
    icon: Wallet,
    title: "Strict Budget Protection",
    desc: "Set a ₹300 ceiling once and Genie persists it across cart edits and checkout so hidden fees or swaps never break your limit.",
  },
  {
    icon: Lock,
    title: "Two-Stage Explicit Consent",
    desc: "Every order generates a single-use server confirmation ID. Orders above ₹2,000 require an extra second approval.",
  },
  {
    icon: Clock,
    title: "Live Simulated Tracking",
    desc: "Track PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED in real time over Server-Sent Events.",
  },
  {
    icon: Code2,
    title: "Standardized Remote /mcp",
    desc: "External MCP assistants and Genie share the exact same 13 authenticated Streamable HTTP tools.",
  },
];

export default function LandingPage() {
  const router = useRouter();
  const { session } = useAuth();
  const heroRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const heroImageY = useTransform(scrollYProgress, [0, 1], [0, 48]);
  const accentFloatY = useTransform(scrollYProgress, [0, 1], [0, -28]);

  const handleSamplePrompt = (promptText: string) => {
    const chatUrl = `/chat?prompt=${encodeURIComponent(promptText)}`;
    if (session) {
      router.push(chatUrl);
    } else {
      router.push(`/login?next=${encodeURIComponent(chatUrl)}`);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <AppNavbar />

      {/* Editorial Hero */}
      <section ref={heroRef} className="relative overflow-hidden pt-10 pb-16 sm:pt-16 sm:pb-24">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-0 h-[420px] w-[420px] rounded-full bg-[#E85D04]/8 blur-3xl"
        />

        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12">
          {/* Left Copy */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
            className="lg:col-span-6 space-y-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-[#E5DDD0] bg-[#FFFDF9]/90 px-3.5 py-1.5 text-xs font-medium text-[#57534E] shadow-xs">
              <GenieIcon size={20} />
              <span>6 Cities · 120 Restaurants · 3,000 Dishes · Open MCP</span>
            </div>

            <h1 className="font-display text-4xl font-bold leading-[1.08] text-[#1C1917] sm:text-5xl lg:text-6xl">
              Your cravings.
              <br />
              <span className="text-[#E85D04]">One conversation.</span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#57534E] sm:text-lg">
              Tell Genie what you&apos;re craving, your budget and dietary preferences. Discover
              compatible food and order through a single conversation.
            </p>

            {/* Primary & Secondary CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href={session ? "/chat" : "/login?next=%2Fchat"}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#E85D04] px-6 py-3.5 text-sm font-semibold text-white shadow-md shadow-[#E85D04]/25 transition hover:bg-[#C94A02]"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Ask Genie
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/restaurants"
                className="inline-flex items-center gap-2 rounded-2xl border border-[#E5DDD0] bg-[#FFFDF9] px-5 py-3.5 text-sm font-semibold text-[#1C1917] transition hover:bg-[#F3EDE3]"
              >
                <UtensilsCrossed className="h-4 w-4 text-[#E85D04]" aria-hidden="true" />
                Explore Restaurants
              </Link>
            </div>

            {/* Interactive Prompt Chips */}
            <div className="pt-2">
              <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#57534E]">
                Try asking Genie directly
              </p>
              <div className="flex flex-wrap gap-2">
                {SAMPLE_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleSamplePrompt(prompt)}
                    className="group inline-flex items-center gap-1.5 rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-3.5 py-2 text-xs font-medium text-[#1C1917] shadow-xs transition hover:border-[#E85D04]/50 hover:bg-[#FFF1E6]"
                  >
                    <Flame className="h-3.5 w-3.5 text-[#E85D04] transition-transform group-hover:scale-110" />
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>

          {/* Right Curated Food Collage with subtle scroll parallax */}
          <div className="relative lg:col-span-6">
            <motion.div
              style={{ y: heroImageY }}
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.55, ease: "easeOut" }}
              className="relative overflow-hidden rounded-3xl border border-[#E5DDD0] bg-[#FFFDF9] p-2.5 shadow-xl shadow-[#1C1917]/8"
            >
              <div className="relative aspect-[16/11] overflow-hidden rounded-2xl">
                <img
                  src="/images/hero-spread.jpg"
                  alt="Illustrative warm spread of paneer butter masala, saffron biryani, and crispy masala dosa"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#1C1917]/40 via-transparent to-transparent" />
                <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 text-xs text-white">
                  <span className="rounded-lg bg-[#1C1917]/65 px-2.5 py-1 backdrop-blur-md">
                    Illustrative culinary photography
                  </span>
                  <span className="rounded-lg bg-[#15803D]/90 px-2.5 py-1 font-medium">
                    Declared-Allergen Checked ✓
                  </span>
                </div>
              </div>

              <div className="mt-2.5 grid grid-cols-3 gap-2.5">
                {[
                  { src: "/images/cat-biryani.jpg", label: "Biryani" },
                  { src: "/images/cat-south-indian.jpg", label: "South Indian" },
                  { src: "/images/cat-dessert.jpg", label: "Desserts" },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-[#E5DDD0]"
                  >
                    <img
                      src={item.src}
                      alt={`Illustrative ${item.label} dish`}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <span className="absolute bottom-1.5 left-1.5 rounded-md bg-[#1C1917]/70 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
                      {item.label}
                    </span>
                  </div>
                ))}
              </div>
            </motion.div>

            {/* Floating Liquid-Glass Safety Callout */}
            <motion.div
              style={{ y: accentFloatY }}
              className="glass-panel mt-4 hidden rounded-2xl p-3.5 sm:inline-flex items-center gap-3 lg:absolute lg:-bottom-6 lg:-left-6"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#DCFCE7] text-[#15803D]">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="text-xs">
                <p className="font-semibold text-[#1C1917]">Zero-Trust Agent Architecture</p>
                <p className="text-[#57534E]">
                  All 13 MCP tools enforce Postgres & guardrail checks server-side
                </p>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Verified Platform Scope */}
      <section className="border-y border-[#E5DDD0] bg-[#FFFDF9] py-10">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-4 text-center sm:grid-cols-4 sm:px-6">
          {[
            { value: "6 Cities", label: "Bengaluru · Mumbai · Delhi · Hyderabad · Pune · Chennai" },
            { value: "120", label: "Seeded Restaurants in PostgreSQL" },
            { value: "3,000", label: "Dishes with Diet, Spice & Allergen Metadata" },
            { value: "13 Tools", label: "Standardized Remote Streamable HTTP /mcp" },
          ].map((stat) => (
            <div key={stat.value}>
              <p className="font-display text-2xl font-bold text-[#E85D04] sm:text-3xl">
                {stat.value}
              </p>
              <p className="mt-1 text-xs text-[#57534E]">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How Genie Works */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#E85D04]">
            Engineered for Trust & Speed
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold text-[#1C1917] sm:text-4xl">
            How Twiggy Genie turns cravings into verified orders
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#57534E] sm:text-base">
            Every recommendation, cart update, confirmation preview, and order placement flows
            through the exact same authenticated MCP server available to external AI clients.
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURE_CARDS.map((card, idx) => {
            const Icon = card.icon;
            return (
              <motion.div
                key={card.title}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.35, delay: idx * 0.04 }}
                className="editorial-card rounded-2xl p-5"
              >
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF1E6] text-[#E85D04]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-4 font-semibold text-[#1C1917]">{card.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#57534E]">{card.desc}</p>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* Bottom CTA Strip */}
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">
        <div className="glass-panel flex flex-col items-start justify-between gap-6 rounded-3xl p-6 sm:flex-row sm:items-center sm:p-10">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#1C1917] sm:text-3xl">
              Ready to try Genie or inspect our live MCP tools?
            </h2>
            <p className="mt-1.5 text-sm text-[#57534E]">
              Sign up or spin up a fresh isolated evaluator account in one click.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/mcp-docs"
              className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-4 py-2.5 text-sm font-semibold text-[#1C1917] hover:bg-[#F3EDE3]"
            >
              Inspect /mcp Tools
            </Link>
            <Link
              href={session ? "/chat" : "/login?next=%2Fchat"}
              className="rounded-xl bg-[#E85D04] px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#E85D04]/25 hover:bg-[#C94A02]"
            >
              Launch Genie Workspace
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

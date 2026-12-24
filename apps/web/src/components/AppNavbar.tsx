"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Code2,
  LogOut,
  MapPin,
  Menu,
  Package,
  ShoppingBag,
  Sparkles,
  User,
  Users,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { TwiggyLogo } from "./BrandMark";

const NAV_LINKS = [
  { href: "/chat", label: "Ask Genie", icon: Sparkles },
  { href: "/restaurants", label: "Restaurants", icon: UtensilsCrossed },
  { href: "/groups", label: "Group Order", icon: Users },
  { href: "/orders", label: "Orders", icon: Package },
  { href: "/profile", label: "Profile", icon: User },
  { href: "/addresses", label: "Addresses", icon: MapPin },
  { href: "/mcp-docs", label: "MCP Docs", icon: Code2 },
];

export function AppNavbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { session, logout } = useAuth();
  const { cart } = useCart();
  const [mobileOpen, setMobileOpen] = useState(false);

  const cartCount = cart?.itemCount ?? cart?.item_count ?? 0;

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    router.push("/login");
  };

  return (
    <header className="glass-nav sticky top-0 z-40 w-full">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <TwiggyLogo href={session ? "/chat" : "/"} />

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main Navigation">
          {(session
            ? NAV_LINKS
            : NAV_LINKS.filter((l) => ["/restaurants", "/mcp-docs"].includes(l.href))
          ).map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[#FFF1E6] text-[#C94A02]"
                    : "text-[#57534E] hover:bg-[#F3EDE3]/70 hover:text-[#1C1917]"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </Link>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          {session ? (
            <>
              <span className="hidden items-center gap-1.5 rounded-full border border-[#E5DDD0] bg-[#FFFDF9]/90 px-3 py-1 text-xs font-medium text-[#57534E] xl:inline-flex">
                <span className="h-2 w-2 rounded-full bg-[#15803D]" />
                {session.addresses[0]?.city ?? "Bengaluru"} · {session.profile.diet}
              </span>
              <Link
                href="/cart"
                className="relative inline-flex items-center gap-1.5 rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-3 py-2 text-sm font-medium text-[#1C1917] shadow-xs transition hover:border-[#E85D04]/40"
                aria-label={`Cart (${cartCount} items)`}
              >
                <ShoppingBag className="h-4 w-4 text-[#E85D04]" aria-hidden="true" />
                <span className="hidden sm:inline">Cart</span>
                {cartCount > 0 && (
                  <span className="font-mono-code rounded-full bg-[#E85D04] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white">
                    {cartCount}
                  </span>
                )}
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="hidden items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-[#57534E] transition hover:bg-[#FEE2E2]/60 hover:text-[#DC2626] lg:inline-flex"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Logout
              </button>
            </>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                href="/login"
                className="rounded-xl px-4 py-2 text-sm font-medium text-[#1C1917] hover:bg-[#F3EDE3]"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="rounded-xl bg-[#E85D04] px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-[#E85D04]/25 transition hover:bg-[#C94A02]"
              >
                Get Started
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] text-[#1C1917] lg:hidden"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-[#E5DDD0] bg-[#FFFDF9] px-4 py-4 lg:hidden">
          <div className="flex flex-col gap-1">
            {(session
              ? NAV_LINKS
              : [
                  { href: "/", label: "Home", icon: Sparkles },
                  ...NAV_LINKS.filter((l) => ["/restaurants", "/mcp-docs"].includes(l.href)),
                ]
            ).map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setMobileOpen(false)}
                className={`inline-flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium ${
                  pathname === href
                    ? "bg-[#FFF1E6] text-[#C94A02]"
                    : "text-[#1C1917] hover:bg-[#F3EDE3]"
                }`}
              >
                <Icon className="h-4 w-4 text-[#E85D04]" />
                {label}
              </Link>
            ))}
            {session ? (
              <button
                type="button"
                onClick={handleLogout}
                className="mt-2 inline-flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-[#DC2626] hover:bg-[#FEE2E2]/50"
              >
                <LogOut className="h-4 w-4" />
                Logout
              </button>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl border border-[#E5DDD0] py-2.5 text-center text-sm font-medium text-[#1C1917]"
                >
                  Log in
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl bg-[#E85D04] py-2.5 text-center text-sm font-semibold text-white"
                >
                  Sign up
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

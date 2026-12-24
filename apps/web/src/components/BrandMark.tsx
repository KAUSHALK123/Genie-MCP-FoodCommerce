"use client";

import Link from "next/link";

export function TwiggyLogo({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2.5 group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E85D04]/50 rounded-xl"
    >
      <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-[#E85D04] text-white shadow-sm shadow-[#E85D04]/30 transition-transform duration-200 group-hover:scale-105">
        <svg viewBox="0 0 32 32" className="h-5 w-5" fill="none" aria-hidden="true">
          {/* Warm culinary bowl arc */}
          <path
            d="M6 17.5C6 22.47 10.48 26.5 16 26.5C21.52 26.5 26 22.47 26 17.5H6Z"
            fill="currentColor"
            fillOpacity="0.94"
          />
          {/* Fresh herb leaf sprig */}
          <path d="M16 15C16 10.2 19.8 6.5 24.2 6.5C24.2 11.2 20.6 15 16 15Z" fill="#DCFCE7" />
          <path d="M15.8 15C12.1 15 9.2 12.1 9.2 8.4C12.9 8.4 15.8 11.3 15.8 15Z" fill="#FFE5D0" />
        </svg>
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="font-display text-xl font-bold tracking-tight text-[#1C1917]">
            Twiggy
          </span>
          <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#E85D04]">
            Genie AI
          </span>
        </span>
      )}
    </Link>
  );
}

export function GenieIcon({ size = 32 }: { size?: number }) {
  return (
    <span
      style={{ width: size, height: size }}
      className="inline-flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#E85D04] to-[#F59E0B] text-white shadow-sm shadow-[#E85D04]/25"
      aria-hidden="true"
    >
      <svg viewBox="0 0 28 28" className="h-[60%] w-[60%]" fill="none">
        {/* Stylized brass ember / spark diamond */}
        <path
          d="M14 2.5L16.9 11.1L25.5 14L16.9 16.9L14 25.5L11.1 16.9L2.5 14L11.1 11.1L14 2.5Z"
          fill="currentColor"
        />
        <circle cx="22" cy="6" r="1.6" fill="#FEF3C7" />
      </svg>
    </span>
  );
}

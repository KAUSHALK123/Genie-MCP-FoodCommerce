"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Clock, Filter, MapPin, Search, ShieldAlert, Star, UtensilsCrossed } from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import { getCuisineImagePath, SUPPORTED_CITY_OPTIONS } from "@/lib/cuisineMedia";
import type { DietType, RecommendationDish } from "@/lib/types";

interface RestaurantCardRow {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  descriptionUntrusted: string;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  distanceKm: number;
  travelMinutes: number;
  estimatedEtaMinutes: number;
  matchingDishesCount: number;
  sampleDishes: RecommendationDish[];
}

const CUISINES = [
  "",
  "North Indian",
  "South Indian",
  "Biryani",
  "Chinese",
  "Desserts",
  "Beverages",
  "Street Food",
  "Healthy",
];

export default function RestaurantsPage() {
  const { session } = useAuth();

  const [city, setCity] = useState("");
  const [query, setQuery] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [diet, setDiet] = useState<"" | DietType>("");
  const [maxPriceRupees, setMaxPriceRupees] = useState("");
  const [minRating, setMinRating] = useState("");
  const [maxEtaMinutes, setMaxEtaMinutes] = useState("");
  const [maxSpiceLevel, setMaxSpiceLevel] = useState("");
  const [includeClosed, setIncludeClosed] = useState(false);
  const [sortBy, setSortBy] = useState<"rating" | "eta" | "price">("rating");
  const [offset, setOffset] = useState(0);
  const limit = 12;

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [totalMatches, setTotalMatches] = useState(0);
  const [restaurants, setRestaurants] = useState<RestaurantCardRow[]>([]);

  useEffect(() => {
    if (session && !city) {
      const defCity =
        session.addresses.find((a) => a.isDefault)?.city ?? session.addresses[0]?.city ?? "";
      if (defCity) setCity(defCity);
    }
  }, [session, city]);

  const fetchCatalog = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams();
      if (city) qs.set("city", city);
      if (query.trim()) qs.set("query", query.trim());
      if (cuisine) qs.set("cuisine", cuisine);
      if (diet) qs.set("diet", diet);
      if (maxPriceRupees.trim()) qs.set("maxPriceRupees", maxPriceRupees.trim());
      if (minRating.trim()) qs.set("minRating", minRating.trim());
      if (maxEtaMinutes.trim()) qs.set("maxEtaMinutes", maxEtaMinutes.trim());
      if (maxSpiceLevel.trim()) qs.set("maxSpiceLevel", maxSpiceLevel.trim());
      if (includeClosed) qs.set("includeClosed", "true");
      qs.set("sortBy", sortBy);
      qs.set("limit", String(limit));
      qs.set("offset", String(offset));

      const res = await apiFetch<{
        totalMatches: number;
        restaurants: RestaurantCardRow[];
      }>(`/restaurants?${qs.toString()}`);

      setTotalMatches(res.totalMatches);
      setRestaurants(res.restaurants);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load restaurants.");
    } finally {
      setLoading(false);
    }
  }, [
    city,
    query,
    cuisine,
    diet,
    maxPriceRupees,
    minRating,
    maxEtaMinutes,
    maxSpiceLevel,
    includeClosed,
    sortBy,
    offset,
  ]);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  const resetFilters = () => {
    setQuery("");
    setCuisine("");
    setDiet("");
    setMaxPriceRupees("");
    setMinRating("");
    setMaxEtaMinutes("");
    setMaxSpiceLevel("");
    setIncludeClosed(false);
    setOffset(0);
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <AppNavbar />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-[#1C1917]">Explore Restaurants</h1>
            <p className="mt-1 text-sm text-[#57534E]">
              Live database catalog across 6 cities.{" "}
              {session
                ? `Filtered automatically for your ${session.profile.diet} & allergen profile.`
                : "Sign in for personalized dietary & allergen filtering."}
            </p>
          </div>
          <Link
            href="/chat"
            className="rounded-xl bg-[#E85D04] px-4 py-2.5 text-xs font-semibold text-white shadow-xs shadow-[#E85D04]/25 hover:bg-[#C94A02]"
          >
            Ask Genie Instead
          </Link>
        </div>

        {/* Filter Bar */}
        <div className="editorial-card mt-6 rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#57534E]">
            <Filter className="h-3.5 w-3.5 text-[#E85D04]" />
            Catalog Filters
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-5">
            <div className="relative sm:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#57534E]" />
              <input
                value={query}
                onChange={(e) => {
                  setOffset(0);
                  setQuery(e.target.value);
                }}
                placeholder="Search restaurant or dish name..."
                className="w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] py-2 pr-3 pl-9 text-sm"
              />
            </div>

            <select
              value={city}
              onChange={(e) => {
                setOffset(0);
                setCity(e.target.value);
              }}
              aria-label="Filter by city"
              className="rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
            >
              <option value="">All Cities</option>
              {SUPPORTED_CITY_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={cuisine}
              onChange={(e) => {
                setOffset(0);
                setCuisine(e.target.value);
              }}
              aria-label="Filter by cuisine"
              className="rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
            >
              {CUISINES.map((c) => (
                <option key={c || "all"} value={c}>
                  {c || "All Cuisines"}
                </option>
              ))}
            </select>

            <select
              value={diet}
              onChange={(e) => {
                setOffset(0);
                setDiet(e.target.value as "" | DietType);
              }}
              aria-label="Filter by dietary category"
              className="rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
            >
              <option value="">Profile / All Diets</option>
              <option value="veg">Vegetarian</option>
              <option value="jain">Jain</option>
              <option value="eggetarian">Eggetarian</option>
              <option value="nonveg">Non-Vegetarian</option>
            </select>

            <input
              type="number"
              min={50}
              placeholder="Max Price (₹)"
              value={maxPriceRupees}
              onChange={(e) => {
                setOffset(0);
                setMaxPriceRupees(e.target.value);
              }}
              className="font-mono-code rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
            />

            <input
              type="number"
              min={1}
              max={5}
              step={0.1}
              placeholder="Min Rating (e.g. 4.2)"
              value={minRating}
              onChange={(e) => {
                setOffset(0);
                setMinRating(e.target.value);
              }}
              className="font-mono-code rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
            />

            <input
              type="number"
              min={10}
              max={120}
              placeholder="Max ETA (min)"
              value={maxEtaMinutes}
              onChange={(e) => {
                setOffset(0);
                setMaxEtaMinutes(e.target.value);
              }}
              className="font-mono-code rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
            />

            <input
              type="number"
              min={0}
              max={5}
              placeholder="Max Spice (0-5)"
              value={maxSpiceLevel}
              onChange={(e) => {
                setOffset(0);
                setMaxSpiceLevel(e.target.value);
              }}
              className="font-mono-code rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
            />

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "rating" | "eta" | "price")}
              aria-label="Sort restaurants"
              className="rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
            >
              <option value="rating">Sort: Highest Rated</option>
              <option value="eta">Sort: Fastest ETA</option>
              <option value="price">Sort: Price Band</option>
            </select>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5DDD0]/60 pt-3 text-xs">
            <label className="inline-flex items-center gap-2 text-[#57534E]">
              <input
                type="checkbox"
                checked={includeClosed}
                onChange={(e) => {
                  setOffset(0);
                  setIncludeClosed(e.target.checked);
                }}
                className="rounded border-[#E5DDD0] accent-[#E85D04]"
              />
              Include closed restaurants (ordering remains disabled)
            </label>
            <div className="flex items-center gap-3">
              <span className="text-[#57534E]">
                Showing <strong>{restaurants.length}</strong> of <strong>{totalMatches}</strong>
              </span>
              <button
                type="button"
                onClick={resetFilters}
                className="font-semibold text-[#E85D04] hover:underline"
              >
                Reset Filters
              </button>
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-6 rounded-2xl border border-[#FECACA] bg-[#FEE2E2] p-4 text-sm text-[#991B1B]">
            {errorMsg}
          </div>
        )}

        {/* Results Grid */}
        {loading ? (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-72 animate-pulse rounded-2xl bg-[#E5DDD0]/50" />
            ))}
          </div>
        ) : restaurants.length === 0 ? (
          <div className="editorial-card mt-8 rounded-3xl p-10 text-center">
            <UtensilsCrossed className="mx-auto h-9 w-9 text-[#57534E]/60" />
            <h2 className="mt-3 font-display text-xl font-bold text-[#1C1917]">
              No matching restaurants found
            </h2>
            <p className="mt-1 text-sm text-[#57534E]">
              Try clearing a filter, broadening your ETA/budget, or switching city.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 rounded-xl bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white"
            >
              Show All Open Restaurants
            </button>
          </div>
        ) : (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {restaurants.map((r) => (
              <Link
                key={r.id}
                href={`/restaurants/${r.id}`}
                className="editorial-card group overflow-hidden rounded-2xl transition duration-200 hover:-translate-y-0.5 hover:shadow-md flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-[16/9] overflow-hidden bg-[#F3EDE3]">
                    <img
                      src={getCuisineImagePath(r.cuisine)}
                      alt={`Illustrative ${r.cuisine} dish for ${r.name}`}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <span className="absolute top-2.5 left-2.5 rounded-lg bg-[#1C1917]/75 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
                      {r.cuisine}
                    </span>
                    <span
                      className={`absolute top-2.5 right-2.5 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                        r.isOpen ? "bg-[#DCFCE7] text-[#15803D]" : "bg-[#FEE2E2] text-[#DC2626]"
                      }`}
                    >
                      {r.isOpen ? "Open" : "Closed"}
                    </span>
                  </div>

                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono-code text-[11px] text-[#57534E]">{r.id}</span>
                        <h3 className="font-display text-lg font-bold text-[#1C1917] group-hover:text-[#E85D04]">
                          {r.name}
                        </h3>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#FEF3C7] px-2 py-0.5 text-xs font-bold text-[#92400E]">
                        <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                        {r.rating.toFixed(1)}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[#57534E]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-[#E85D04]" />
                        {r.city} ({r.distanceKm} km)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-[#E85D04]" />~{r.estimatedEtaMinutes} min
                      </span>
                    </div>

                    {!r.isOpen && (
                      <div className="mt-2.5 flex items-center gap-1.5 rounded-lg bg-[#FEE2E2] px-2.5 py-1.5 text-[11px] font-medium text-[#991B1B]">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Currently closed — ordering disabled
                      </div>
                    )}

                    <p className="mt-2.5 text-xs text-[#57534E]">
                      {r.matchingDishesCount} compatible dishes · Hours {r.openHours}
                    </p>
                  </div>
                </div>

                <div className="border-t border-[#E5DDD0]/70 px-4 py-2.5 text-xs font-semibold text-[#E85D04]">
                  View Menu →
                </div>
              </Link>
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalMatches > limit && (
          <div className="mt-8 flex items-center justify-center gap-3">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset((o) => Math.max(0, o - limit))}
              className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-4 py-2 text-xs font-semibold text-[#1C1917] disabled:opacity-40"
            >
              Previous
            </button>
            <span className="font-mono-code text-xs text-[#57534E]">
              Page {Math.floor(offset / limit) + 1} of {Math.ceil(totalMatches / limit)}
            </span>
            <button
              type="button"
              disabled={offset + limit >= totalMatches}
              onClick={() => setOffset((o) => o + limit)}
              className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-4 py-2 text-xs font-semibold text-[#1C1917] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

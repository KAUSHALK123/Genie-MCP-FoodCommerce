"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Clock, MapPin, ShieldAlert, Star } from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { DishCard } from "@/components/DishCard";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/api";
import { getCuisineImagePath } from "@/lib/cuisineMedia";
import type { RecommendationDish } from "@/lib/types";

interface RestaurantDetail {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  descriptionUntrusted: string;
  rating: number;
  openHours: string;
  isOpen: boolean;
  distanceKm: number;
  travelMinutes: number;
}

export default function RestaurantMenuPage() {
  const params = useParams<{ id: string }>();
  const { session } = useAuth();
  const [restaurant, setRestaurant] = useState<RestaurantDetail | null>(null);
  const [dishes, setDishes] = useState<RecommendationDish[]>([]);
  const [query, setQuery] = useState("");
  const [includeUnsafe, setIncludeUnsafe] = useState(true);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadMenu = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set("query", query.trim());
      if (includeUnsafe) qs.set("includeUnsafe", "true");
      qs.set("limit", "30");

      const res = await apiFetch<{
        restaurant: RestaurantDetail;
        dishes: RecommendationDish[];
      }>(`/restaurants/${encodeURIComponent(params.id)}/menu?${qs.toString()}`);

      setRestaurant(res.restaurant);
      setDishes(res.dishes);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load menu.");
    } finally {
      setLoading(false);
    }
  }, [params.id, query, includeUnsafe]);

  useEffect(() => {
    void loadMenu();
  }, [loadMenu]);

  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <AppNavbar />

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Link
          href="/restaurants"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] hover:text-[#E85D04]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Restaurants
        </Link>

        {loading && !restaurant ? (
          <div className="mt-6 space-y-4 animate-pulse">
            <div className="h-44 rounded-3xl bg-[#E5DDD0]/60" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="h-48 rounded-2xl bg-[#E5DDD0]/40" />
              <div className="h-48 rounded-2xl bg-[#E5DDD0]/40" />
              <div className="h-48 rounded-2xl bg-[#E5DDD0]/40" />
            </div>
          </div>
        ) : errorMsg ? (
          <div className="mt-6 rounded-2xl border border-[#FECACA] bg-[#FEE2E2] p-6 text-sm text-[#991B1B]">
            {errorMsg}
          </div>
        ) : restaurant ? (
          <>
            {/* Restaurant Hero */}
            <div className="editorial-card mt-4 overflow-hidden rounded-3xl grid lg:grid-cols-12">
              <div className="relative aspect-[16/9] lg:aspect-auto lg:col-span-4 bg-[#F3EDE3]">
                <img
                  src={getCuisineImagePath(restaurant.cuisine)}
                  alt={`Illustrative ${restaurant.cuisine} cuisine for ${restaurant.name}`}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="p-6 lg:col-span-8 flex flex-col justify-between">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-code rounded-md bg-[#F3EDE3] px-2 py-0.5 text-xs text-[#57534E]">
                        {restaurant.id}
                      </span>
                      <span className="rounded-md bg-[#FFF1E6] px-2 py-0.5 text-xs font-semibold text-[#C94A02]">
                        {restaurant.cuisine}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                          restaurant.isOpen
                            ? "bg-[#DCFCE7] text-[#15803D]"
                            : "bg-[#FEE2E2] text-[#DC2626]"
                        }`}
                      >
                        {restaurant.isOpen ? "Open Now" : "Closed"}
                      </span>
                    </div>

                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#FEF3C7] px-2.5 py-1 text-xs font-bold text-[#92400E]">
                      <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                      {restaurant.rating.toFixed(1)}
                    </span>
                  </div>

                  <h1 className="mt-2 font-display text-3xl font-bold text-[#1C1917]">
                    {restaurant.name}
                  </h1>

                  <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-[#57534E]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[#E85D04]" />
                      {restaurant.city} · {restaurant.distanceKm} km
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#E85D04]" />~{restaurant.travelMinutes}{" "}
                      min travel · Hours {restaurant.openHours}
                    </span>
                  </div>

                  {/* Untrusted Merchant Description strictly displayed as plain escaped text */}
                  <div className="mt-3 rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] p-3 text-xs text-[#57534E]">
                    <span className="font-semibold uppercase tracking-wider text-[10px] text-[#57534E]">
                      Untrusted Merchant Description (Read-only):{" "}
                    </span>
                    {restaurant.descriptionUntrusted}
                  </div>
                </div>

                {!restaurant.isOpen && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-3 py-2 text-xs font-medium text-[#991B1B]">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    This restaurant is currently closed. Adding dishes and placing orders are
                    blocked deterministically.
                  </div>
                )}
              </div>
            </div>

            {/* Menu Controls */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search dishes on this menu..."
                className="w-full rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-3.5 py-2 text-sm sm:w-72"
              />
              {session && (
                <label className="inline-flex items-center gap-2 text-xs text-[#57534E]">
                  <input
                    type="checkbox"
                    checked={includeUnsafe}
                    onChange={(e) => setIncludeUnsafe(e.target.checked)}
                    className="rounded border-[#E5DDD0] accent-[#E85D04]"
                  />
                  Show incompatible dishes with safety warning (Add disabled)
                </label>
              )}
            </div>

            {!session && (
              <div className="mt-4 rounded-xl border border-[#E5DDD0] bg-[#FFF1E6]/70 px-4 py-3 text-xs text-[#9A3412]">
                <Link
                  href={`/login?next=/restaurants/${restaurant.id}`}
                  className="font-semibold underline"
                >
                  Sign in or launch a quick demo user
                </Link>{" "}
                to add dishes to your cart with automatic allergen & dietary enforcement.
              </div>
            )}

            {/* Menu Dish Cards */}
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {dishes.map((dish) => (
                <DishCard
                  key={dish.id}
                  dish={dish}
                  restaurantName={restaurant.name}
                  restaurantIsOpen={restaurant.isOpen}
                />
              ))}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

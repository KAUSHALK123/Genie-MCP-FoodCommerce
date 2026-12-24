"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, MapPin, Plus, Star, Trash2 } from "lucide-react";
import { AppNavbar } from "@/components/AppNavbar";
import { RequireAuthGuard } from "@/components/RequireAuthGuard";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { apiFetch } from "@/lib/api";
import { SUPPORTED_CITY_OPTIONS } from "@/lib/cuisineMedia";
import type { UserAddressRecord } from "@/lib/types";

function AddressesInner() {
  const { refreshAuth } = useAuth();
  const { refreshCart } = useCart();
  const [addresses, setAddresses] = useState<UserAddressRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [label, setLabel] = useState("Home");
  const [addressLine, setAddressLine] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [isDefault, setIsDefault] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadAddresses = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ addresses: UserAddressRecord[] }>("/addresses");
      setAddresses(res.addresses);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load addresses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAddresses();
  }, [loadAddresses]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await apiFetch("/addresses", {
        method: "POST",
        body: JSON.stringify({
          label: label.trim() || "Home",
          addressLine: addressLine.trim(),
          city,
          isDefault,
        }),
      });
      setAddressLine("");
      await loadAddresses();
      await refreshAuth();
      await refreshCart();
      setStatusMsg("Address added successfully.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not add address.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetDefault = async (id: string) => {
    setErrorMsg(null);
    try {
      await apiFetch(`/addresses/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ isDefault: true }),
      });
      await loadAddresses();
      await refreshAuth();
      await refreshCart();
      setStatusMsg("Default delivery address updated.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not set default address.");
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    try {
      await apiFetch(`/addresses/${id}`, { method: "DELETE" });
      await loadAddresses();
      await refreshAuth();
      setStatusMsg("Address removed.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not delete address.");
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-bold text-[#1C1917]">Delivery Addresses</h1>
      <p className="mt-1 text-sm text-[#57534E]">
        ETA distance and restaurant city filtering automatically use your active default address.
      </p>

      {statusMsg && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#BBF7D0] bg-[#DCFCE7] px-4 py-2.5 text-xs font-medium text-[#15803D]">
          <CheckCircle2 className="h-4 w-4" />
          {statusMsg}
        </div>
      )}

      {errorMsg && (
        <div className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEE2E2] px-4 py-2.5 text-xs text-[#991B1B]">
          {errorMsg}
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Address List */}
        <div className="space-y-3 lg:col-span-7">
          {loading ? (
            <div className="space-y-3 animate-pulse">
              <div className="h-24 rounded-2xl bg-[#E5DDD0]/60" />
              <div className="h-24 rounded-2xl bg-[#E5DDD0]/40" />
            </div>
          ) : addresses.length === 0 ? (
            <div className="editorial-card rounded-2xl p-6 text-center text-sm text-[#57534E]">
              No saved addresses yet. Add your first delivery address on the right.
            </div>
          ) : (
            addresses.map((addr) => (
              <div
                key={addr.id}
                className={`editorial-card flex items-start justify-between gap-4 rounded-2xl p-4 ${
                  addr.isDefault ? "border-[#E85D04]/50 bg-[#FFFDF9]" : ""
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-[#E85D04]" />
                    <span className="font-semibold text-[#1C1917]">{addr.label}</span>
                    {addr.isDefault && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
                        <Star className="h-3 w-3 fill-current" /> Default
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-[#1C1917]">{addr.addressLine}</p>
                  <p className="font-mono-code mt-1 text-xs text-[#57534E]">
                    {addr.city} · ({addr.lat.toFixed(4)}, {addr.lng.toFixed(4)})
                  </p>
                </div>

                <div className="flex flex-col items-end gap-2">
                  {!addr.isDefault && (
                    <button
                      type="button"
                      onClick={() => void handleSetDefault(addr.id)}
                      className="rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] px-2.5 py-1 text-xs font-medium text-[#1C1917] hover:bg-[#FFF1E6]"
                    >
                      Set Default
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={addresses.length <= 1}
                    onClick={() => void handleDelete(addr.id)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[#57534E] hover:bg-[#FEE2E2] hover:text-[#DC2626] disabled:cursor-not-allowed disabled:opacity-40"
                    title={
                      addresses.length <= 1 ? "Cannot delete your only address" : "Delete address"
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Add Address Form */}
        <form onSubmit={handleAdd} className="editorial-card h-fit rounded-2xl p-5 lg:col-span-5">
          <h2 className="font-display text-lg font-bold text-[#1C1917]">Add New Address</h2>
          <div className="mt-4 space-y-3.5">
            <div>
              <label htmlFor="addr-label" className="block text-xs font-semibold text-[#1C1917]">
                Label
              </label>
              <input
                id="addr-label"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Work"
                className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="addr-city" className="block text-xs font-semibold text-[#1C1917]">
                City
              </label>
              <select
                id="addr-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
              >
                {SUPPORTED_CITY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="addr-line" className="block text-xs font-semibold text-[#1C1917]">
                Street / Area Address
              </label>
              <input
                id="addr-line"
                required
                minLength={3}
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
                placeholder="MG Road, Tech Park Gate 2"
                className="mt-1 w-full rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3 py-2 text-sm"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-[#1C1917]">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="rounded border-[#E5DDD0] accent-[#E85D04]"
              />
              Make this my default delivery address
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#E85D04] py-2.5 text-sm font-semibold text-white shadow-sm shadow-[#E85D04]/25 hover:bg-[#C94A02] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {submitting ? "Adding..." : "Save Address"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AddressesPage() {
  return (
    <div className="min-h-screen bg-[#FAF7F2]">
      <AppNavbar />
      <RequireAuthGuard>
        <AddressesInner />
      </RequireAuthGuard>
    </div>
  );
}

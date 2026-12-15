"use client";

import { useEffect, useState } from "react";

export interface AddressPin {
  id: string;
  latitude: number;
  longitude: number;
  mapAddress?: string | null;
}

export function formatMapAddress(properties: Record<string, unknown>): string {
  const value = (key: string) => typeof properties[key] === "string" ? (properties[key] as string).trim() : "";
  const street = [value("housenumber"), value("street")].filter(Boolean).join(" ");
  const city = [value("postcode"), value("city")].filter(Boolean).join(" ");
  return [...new Set([value("name"), street, value("district"), city, value("state"), value("country")].filter(Boolean))].join(", ");
}

export async function reverseMapAddress(latitude: number, longitude: number): Promise<string | null> {
  const params = new URLSearchParams({ lat: String(latitude), lon: String(longitude), limit: "1", lang: "en" });
  const response = await fetch(`https://photon.komoot.io/reverse?${params}`, {
    headers: { Accept: "application/json" }, credentials: "omit", referrerPolicy: "strict-origin-when-cross-origin",
  });
  if (!response.ok) return null;
  const body = await response.json() as { features?: Array<{ properties?: Record<string, unknown> }> };
  const address = formatMapAddress(body.features?.[0]?.properties ?? {});
  return address || null;
}

export function useMapAddresses(pins: AddressPin[]): Record<string, string> {
  const [resolved, setResolved] = useState<Record<string, string>>({});
  const key = pins.filter((pin) => !pin.mapAddress).map((pin) => `${pin.id}:${pin.latitude}:${pin.longitude}`).join("|");
  useEffect(() => {
    let active = true;
    const missing = pins.filter((pin) => !pin.mapAddress);
    void Promise.all(missing.map(async (pin) => {
      try {
        const address = await reverseMapAddress(pin.latitude, pin.longitude);
        if (active && address) setResolved((current) => ({ ...current, [pin.id]: address }));
      } catch { /* Address lookup is optional; the map pin remains available. */ }
    }));
    return () => { active = false; };
  // Pins are identified by stable coordinates and IDs in the key.
  }, [key]);
  return resolved;
}

"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { Alert, Card, Input } from "@/components/shared/controls";
import { BackIcon, Button } from "@/components/shared/button";
import { Dialog } from "@/components/shared/dialog";
import { LocationMap, type MapPoint } from "@/components/shared/LocationMap";
import { formatMapAddress, reverseMapAddress, useMapAddresses } from "@/shared/map-address";

type Slot = { id: string; label: string; radiusM: number; active: boolean; pin: null | { id: string; companyName: string; mapAddress: string | null; latitude: number; longitude: number; createdAt: string } };
type Locations = { locationRequired: boolean; canConfigure: boolean; remainingSlots: number; slots: Slot[] };
type SearchResult = { latitude: number; longitude: number; label: string };

export function InternLocations({ classroomId }: { classroomId: string }) {
  const [data, setData] = useState<Locations | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedSlot, setSelectedSlot] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [point, setPoint] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locationLabel, setLocationLabel] = useState("");
  const [focusedPoint, setFocusedPoint] = useState<MapPoint | null>(null);
  const [searchText, setSearchText] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try { const response = await apiRequest<Locations>(`/api/v1/intern/classrooms/${encodeURIComponent(classroomId)}/locations`); setData(response.data); }
    catch (reason) { setError(reason instanceof ApiError ? reason.message : "Unable to load classroom locations."); }
    finally { setLoading(false); }
  }, [classroomId]);
  useEffect(() => { void load(); }, [load]);

  const available = data?.slots.filter((slot) => slot.active && !slot.pin) ?? [];
  const addressPins = data?.slots.flatMap((slot) => slot.pin ? [slot.pin] : []) ?? [];
  const resolvedAddresses = useMapAddresses(addressPins);
  const savedPoints: MapPoint[] = data?.slots.filter((slot) => slot.pin).map((slot) => ({
    latitude: slot.pin!.latitude, longitude: slot.pin!.longitude, label: slot.pin!.companyName, radiusM: slot.radiusM,
  })) ?? [];
  const chosenSlot = available.find((slot) => slot.id === selectedSlot) ?? available[0];

  function selectPoint(value: SearchResult) {
    setPoint(value);
    setLocationLabel(value.label);
    setMessage("");
  }

  function useCurrentLocation() {
    setError("");
    setMessage("");
    setSearchResults([]);
    if (!window.isSecureContext) {
      setError("Current location requires HTTPS or localhost. Open this site securely and try again.");
      return;
    }
    if (!navigator.geolocation) {
      setError("This browser does not support current location. Search for the company address instead.");
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        const age = Date.now() - position.timestamp;
        if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
          || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
          || !Number.isFinite(position.timestamp) || age > 60_000 || age < -5_000) {
          setError("The browser did not return a fresh, valid position. Try again or search for the company address.");
          setLocating(false);
          return;
        }
        setPoint({ latitude, longitude });
        setLocationLabel("Finding map address…");
        void reverseMapAddress(latitude, longitude).then((address) => setLocationLabel(address ?? "Current location")).catch(() => setLocationLabel("Current location"));
        setSearchText("");
        setMessage("Current location captured. Review the pin and radius on the map before saving.");
        setLocating(false);
      },
      (reason) => {
        setError(reason.code === reason.PERMISSION_DENIED
          ? "Location permission was denied. Allow location access for this site in your browser settings and try again."
          : reason.code === reason.TIMEOUT
            ? "Getting your current location timed out. Retry or search for the company address."
            : "Your current location is unavailable. Check your device location services and retry.");
        setLocating(false);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
  }

  async function searchLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = searchText.trim();
    if (query.length < 2) return;
    setError(""); setSearchResults([]); setSearching(true);
    try {
      const params = new URLSearchParams({ q: query, limit: "5", lang: "en" });
      const response = await fetch(`https://photon.komoot.io/api/?${params.toString()}`, {
        headers: { Accept: "application/json" }, credentials: "omit", referrerPolicy: "strict-origin-when-cross-origin",
      });
      if (!response.ok) throw new Error("Location search is unavailable. Try again or choose a position on the map.");
      const body = await response.json() as { features?: Array<{ geometry?: { coordinates?: unknown[] }; properties?: Record<string, unknown> }> };
      const results = (body.features ?? []).flatMap((feature) => {
        const coordinates = feature.geometry?.coordinates;
        if (!Array.isArray(coordinates) || typeof coordinates[0] !== "number" || typeof coordinates[1] !== "number"
          || !Number.isFinite(coordinates[0]) || !Number.isFinite(coordinates[1])
          || coordinates[0] < -180 || coordinates[0] > 180 || coordinates[1] < -90 || coordinates[1] > 90) return [];
        const label = formatMapAddress(feature.properties ?? {});
        return label ? [{ longitude: coordinates[0], latitude: coordinates[1], label }] : [];
      });
      setSearchResults(results);
      if (!results.length) setError("No matching locations found. Try a nearby street, company, city, or postal code.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Location search is unavailable. Try again or choose a position on the map.");
    } finally { setSearching(false); }
  }

  async function savePin() {
    if (!chosenSlot || !point || !companyName.trim()) return;
    const payload = {
      companyName: companyName.trim(),
      mapAddress: locationLabel !== "Finding map address…" && locationLabel !== "Current location" ? locationLabel.slice(0, 240) : null,
      latitude: Number(point.latitude),
      longitude: Number(point.longitude),
    };
    if (!Number.isFinite(payload.latitude) || payload.latitude < -90 || payload.latitude > 90
      || !Number.isFinite(payload.longitude) || payload.longitude < -180 || payload.longitude > 180) {
      setError("Choose a valid position on the map before saving.");
      return;
    }
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await apiRequest<Locations>(`/api/v1/intern/classrooms/${encodeURIComponent(classroomId)}/locations/${encodeURIComponent(chosenSlot.id)}`, {
        method: "POST", body: payload,
      });
      setConfirmSaveOpen(false);
      setData(response.data); setPoint(null); setLocationLabel(""); setSearchText(""); setSearchResults([]); setCompanyName(""); setSelectedSlot(""); setMessage("Location saved and locked. Contact your Instructor if it needs to be reset.");
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === "PIN_ALREADY_LOCKED") {
        setError("This location was already saved or changed. Refresh to see the current setup.");
      } else if (reason instanceof ApiError) {
        const fieldDetails = Object.entries(reason.fields).map(([field, message]) => `${field}: ${message}`);
        setError(fieldDetails.length ? fieldDetails.join(" ") : reason.serverMessage ?? reason.message);
      } else {
        setError("Unable to save this location.");
      }
    } finally { setSaving(false); }
  }

  if (loading) return <p role="status" className="py-6 text-slate-600">Loading locations…</p>;
  if (error && !data) return <Alert error><p>{error}</p><Button className="mt-3" type="button" variant="secondary" onClick={() => { setLoading(true); void load(); }}>Try again</Button></Alert>;
  if (!data) return null;

  return <section className="space-y-5" aria-labelledby="intern-locations-heading">
    <div><h2 id="intern-locations-heading" className="ui-heading-2 text-slate-950">Classroom locations</h2>
      <p className="mt-1 text-sm text-slate-600">
        {data.locationRequired
          ? "Location checks are enabled. Your fresh browser location must be within an approved radius for each time-in and time-out; browser GPS can be spoofed."
          : "Location checks are disabled. Saved pins will be used only if your Instructor enables them."}
        {" "}Saved pins are not live attendance evidence.
      </p>
      <p className="mt-2 text-sm font-medium text-slate-700">{data.remainingSlots} location {data.remainingSlots === 1 ? "setup" : "setups"} remaining</p>
    </div>
    {message && <Alert>{message}</Alert>}{error && <Alert error>{error}</Alert>}
    {savedPoints.length > 0 && <Card><h3 className="text-base font-semibold text-slate-950">Saved locations</h3><div className="mt-3"><LocationMap points={savedPoints} focusedPoint={focusedPoint} /></div>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">{data.slots.filter((slot) => slot.pin).map((slot) => <li key={slot.id} className="rounded-lg border border-slate-200 p-3 text-sm">
        <button
          type="button"
          className="text-left font-semibold text-blue-800 underline decoration-transparent underline-offset-2 hover:decoration-current focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          aria-label={`Show ${slot.label} at ${slot.pin!.companyName} on map`}
          onClick={() => setFocusedPoint({
            latitude: slot.pin!.latitude,
            longitude: slot.pin!.longitude,
            label: `${slot.label} · ${slot.pin!.companyName}`,
            radiusM: slot.radiusM,
          })}
        >
          {slot.label} · {slot.pin!.companyName}
        </button>
        <p className="mt-1 text-sm text-slate-700">{slot.pin!.mapAddress || resolvedAddresses[slot.pin!.id] || "Map address unavailable"}</p>
        <p className="mt-1 text-slate-600">Radius: {slot.radiusM.toLocaleString()} m</p>
        <p className="mt-1 text-xs text-slate-500">Saved location cannot be moved. Contact your Instructor to reset it.</p>
      </li>)}</ul>
    </Card>}
    {available.length > 0 && data.canConfigure ? <Card>
      <h3 className="text-base font-semibold text-slate-950">Set up a location</h3>
      <p className="mt-1 text-sm text-slate-600">Search for the company and select a result. Review its position and radius on the map before saving.</p>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="space-y-4">
          <label className="block text-sm font-medium text-slate-800">
            Location slot
            <select
              className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2"
              value={chosenSlot?.id ?? ""}
              onChange={(event) => setSelectedSlot(event.target.value)}
            >
            {available.map((slot) => <option key={slot.id} value={slot.id}>{slot.label} · {slot.radiusM.toLocaleString()} m</option>)}
            </select>
          </label>
          <Input label="Company name" maxLength={120} value={companyName} onChange={(event) => setCompanyName(event.target.value)} placeholder="Enter the company name" />
          <form className="space-y-2" onSubmit={(event) => void searchLocation(event)}>
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  label="Search company location"
                  type="search"
                  maxLength={160}
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                  placeholder="Search address, company, or place"
                />
              </div>
              <Button
                type="submit"
                variant="secondary"
                disabled={searching || searchText.trim().length < 2}
                loading={searching}
              >
                Search
              </Button>
            </div>
            {searchResults.length > 0 && (
              <ul aria-label="Location search results" className="max-h-44 overflow-y-auto rounded-md border border-slate-200 bg-white">
                {searchResults.map((result, index) => (
                  <li key={`${result.latitude}-${result.longitude}-${index}`}>
                    <button
                      type="button"
                      className="w-full border-b border-slate-100 px-3 py-2 text-left text-sm hover:bg-blue-50 focus-visible:bg-blue-50 focus-visible:outline-none"
                      onClick={() => {
                        selectPoint(result);
                        setSearchText(result.label);
                        setSearchResults([]);
                      }}
                    >
                      {result.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-[11px] text-slate-500">Place search by Photon; map data © OpenStreetMap contributors.</p>
          </form>
          <Button type="button" variant="secondary" disabled={locating || searching} loading={locating} onClick={useCurrentLocation}>
            Use Current Location
          </Button>
          <p className="text-xs text-slate-500">Choose a search result to preview the location. The red circle shows the selected pin’s allowed attendance radius.</p>
          {point && (
            <div className="rounded-md bg-slate-50 p-3 text-sm">
              <p className="font-medium text-slate-800">Position to save</p>
              <p className="mt-1 text-slate-600">{locationLabel || "Selected on the map"}</p>
              <p className="mt-1 text-slate-600">
                Radius: {chosenSlot?.radiusM.toLocaleString()} m
              </p>
            </div>
          )}
          <Button type="button" disabled={!point || !companyName.trim() || saving} onClick={() => { setError(""); setConfirmSaveOpen(true); }}>Review and save location</Button>
        </div>
        <LocationMap selected={point} points={savedPoints} radiusM={chosenSlot?.radiusM} />
      </div>
    </Card> : (data.slots.filter((slot) => slot.active).length === 0 || available.length === 0) && !data.canConfigure
      ? <p className="text-sm text-slate-600">There are no active location slots available. Contact your Instructor for help.</p>
      : available.length === 0 && data.remainingSlots === 0 && data.slots.some((slot) => slot.active && slot.pin) ? null
        : <p className="text-sm text-slate-600">There are no active location slots yet. Contact your Instructor to add one.</p>}
    {data.slots.filter((slot) => !slot.active && slot.pin).length > 0 && <p className="text-sm text-slate-600">Some saved location slots are inactive. Contact your Instructor for help with attendance.</p>}
    <Dialog
      open={confirmSaveOpen}
      title="Confirm permanent location save"
      description="Review these details before locking this location to your membership. Only your Instructor can reset it later."
      onClose={() => { if (!saving) { setConfirmSaveOpen(false); setError(""); } }}
      actions={
        <>
          <Button
            aria-label="Go back"
            className="size-10 px-0 py-0"
            disabled={saving}
            title="Go back"
            type="button"
            variant="secondary"
            onClick={() => { setConfirmSaveOpen(false); setError(""); }}
          >
            <BackIcon />
          </Button>
          <Button type="button" loading={saving} disabled={!chosenSlot || !point || !companyName.trim()} onClick={() => void savePin()}>
            Save location permanently
          </Button>
        </>
      }
    >
      {chosenSlot && point && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
          <div><p className="text-slate-600">Company</p><p className="font-semibold text-slate-950">{companyName.trim()}</p></div>
          <div><p className="text-slate-600">Location slot</p><p className="font-semibold text-slate-950">{chosenSlot.label}</p></div>
          <div><p className="text-slate-600">Allowed attendance radius</p><p className="font-semibold text-slate-950">{chosenSlot.radiusM.toLocaleString()} m</p></div>
          <div><p className="text-slate-600">Map location</p><p className="font-semibold text-slate-950">{locationLabel || "Selected on the map"}</p></div>
          <LocationMap selected={point} radiusM={chosenSlot.radiusM} />
          {error && <Alert error><p>{error}</p></Alert>}
        </div>
      )}
    </Dialog>
  </section>;
}

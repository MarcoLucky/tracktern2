"use client";

import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useRef, useState } from "react";

export type MapPoint = { latitude: number; longitude: number; label?: string; radiusM?: number };
type Props = { selected?: { latitude: number; longitude: number } | null; points?: MapPoint[]; radiusM?: number; focusedPoint?: MapPoint | null };

function circle(point: MapPoint, radiusM: number) {
  const coordinates: [number, number][] = [];
  const lat = point.latitude * Math.PI / 180;
  const metersPerDegreeLat = 111_320;
  const metersPerDegreeLng = Math.max(1, 111_320 * Math.cos(lat));
  for (let index = 0; index <= 64; index += 1) {
    const angle = index * Math.PI / 32;
    coordinates.push([point.longitude + (Math.cos(angle) * radiusM) / metersPerDegreeLng, point.latitude + (Math.sin(angle) * radiusM) / metersPerDegreeLat]);
  }
  return coordinates;
}

export function LocationMap({ selected, points = [], radiusM = 1000, focusedPoint = null }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import("maplibre-gl").Map | null>(null);
  const [tileError, setTileError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [mapReady, setMapReady] = useState(false);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const pointsKey = points.map((point) => `${point.latitude},${point.longitude},${point.radiusM ?? 0}`).join("|");

  useEffect(() => {
    let active = true;
    let resizeObserver: ResizeObserver | undefined;
    let resizeFrame = 0;
    setMapReady(false);
    void import("maplibre-gl").then((maplibre) => {
      if (!active || !container.current) return;
      maplibre.setWorkerUrl(maplibreWorkerUrl);
      const map = new maplibre.Map({
        container: container.current,
        style: "https://tiles.openfreemap.org/styles/liberty",
        center: selected ? [selected.longitude, selected.latitude] : points[0] ? [points[0].longitude, points[0].latitude] : [103.8198, 1.3521],
        zoom: selected || points.length ? 16 : 11,
        attributionControl: { compact: true },
        interactive: true,
      });
      mapRef.current = map;
      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(() => map.resize());
        resizeObserver.observe(container.current);
      }
      resizeFrame = requestAnimationFrame(() => map.resize());
      map.on("error", () => setTileError(true));
      map.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
      map.on("load", () => {
        if (!active) return;
        map.addSource("saved-pins", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "saved-pin-circles", type: "circle", source: "saved-pins", paint: { "circle-radius": 7, "circle-color": "#1d4ed8", "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
        map.addLayer({
          id: "saved-pin-labels",
          type: "symbol",
          source: "saved-pins",
          layout: {
            "text-field": ["get", "label"],
            "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
            "text-size": 12,
            "text-offset": [0, 1.2],
            "text-anchor": "top",
            "text-max-width": 16,
            "text-allow-overlap": true,
          },
          paint: {
            "text-color": "#172554",
            "text-halo-color": "#ffffff",
            "text-halo-width": 2,
          },
        });
        map.addSource("saved-radii", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "saved-radius-fill", type: "fill", source: "saved-radii", paint: { "fill-color": "#2563eb", "fill-opacity": 0.12 } });
        map.addLayer({ id: "saved-radius-outline", type: "line", source: "saved-radii", paint: { "line-color": "#1d4ed8", "line-width": 2 } });
        setMapReady(true);
      });
    }).catch(() => setTileError(true));
    return () => {
      active = false;
      resizeObserver?.disconnect();
      cancelAnimationFrame(resizeFrame);
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [attempt]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const update = () => {
      const savedSource = map.getSource("saved-pins") as import("maplibre-gl").GeoJSONSource | undefined;
      if (savedSource) savedSource.setData({ type: "FeatureCollection", features: points.map((point, index) => ({
        type: "Feature" as const, properties: { label: point.label ?? `Saved location ${index + 1}` },
        geometry: { type: "Point" as const, coordinates: [point.longitude, point.latitude] },
      })) });
      const radiusSource = map.getSource("saved-radii") as import("maplibre-gl").GeoJSONSource | undefined;
      if (radiusSource) radiusSource.setData({ type: "FeatureCollection", features: points.filter((point) => point.radiusM).map((point) => ({
        type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [circle(point, point.radiusM ?? 1000)] },
      })) });
      const draft = selectedRef.current;
      const pointSource = map.getSource("draft-pin") as import("maplibre-gl").GeoJSONSource | undefined;
      if (draft) {
        const feature = { type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: [draft.longitude, draft.latitude] } };
        const draftSource = map.getSource("draft-radius") as import("maplibre-gl").GeoJSONSource | undefined;
        if (radiusM) {
          const radiusFeature = { type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [circle(draft, radiusM)] } };
          if (draftSource) draftSource.setData(radiusFeature);
          else {
            map.addSource("draft-radius", { type: "geojson", data: radiusFeature });
            map.addLayer({ id: "draft-radius-fill", type: "fill", source: "draft-radius", paint: { "fill-color": "#dc2626", "fill-opacity": 0.14 } });
            map.addLayer({ id: "draft-radius-line", type: "line", source: "draft-radius", paint: { "line-color": "#dc2626", "line-width": 2, "line-dasharray": [2, 2] } });
          }
        }
        if (pointSource) pointSource.setData(feature);
        else {
          map.addSource("draft-pin", { type: "geojson", data: feature });
          map.addLayer({ id: "draft-pin-dot", type: "circle", source: "draft-pin", paint: { "circle-radius": 9, "circle-color": "#dc2626", "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
        }
        const draftBounds = circle(draft, radiusM);
        map.fitBounds([[Math.min(...draftBounds.map(([longitude]) => longitude)), Math.min(...draftBounds.map(([, latitude]) => latitude))], [Math.max(...draftBounds.map(([longitude]) => longitude)), Math.max(...draftBounds.map(([, latitude]) => latitude))]], { padding: 40, maxZoom: 19, duration: 250 });
      } else if (focusedPoint) {
        const boundsPoints = focusedPoint.radiusM ? circle(focusedPoint, focusedPoint.radiusM) : [[focusedPoint.longitude, focusedPoint.latitude] as [number, number]];
        const longitudes = boundsPoints.map(([longitude]) => longitude);
        const latitudes = boundsPoints.map(([, latitude]) => latitude);
        map.fitBounds([[Math.min(...longitudes), Math.min(...latitudes)], [Math.max(...longitudes), Math.max(...latitudes)]], { padding: 40, maxZoom: 19, duration: 400 });
      } else {
        pointSource?.setData({ type: "FeatureCollection", features: [] });
        const draftSource = map.getSource("draft-radius") as import("maplibre-gl").GeoJSONSource | undefined;
        draftSource?.setData({ type: "FeatureCollection", features: [] });
        if (points.length > 1) {
          const longitudes = points.map((point) => point.longitude);
          const latitudes = points.map((point) => point.latitude);
          map.fitBounds([[Math.min(...longitudes), Math.min(...latitudes)], [Math.max(...longitudes), Math.max(...latitudes)]], { padding: 36, maxZoom: 14, duration: 250 });
        }
      }
    };
    update();
  }, [mapReady, selected?.latitude, selected?.longitude, pointsKey, radiusM, focusedPoint?.latitude, focusedPoint?.longitude, focusedPoint?.radiusM]);

  return (
    <div className="space-y-1">
      <div ref={container} className="h-64 w-full overflow-hidden rounded-lg border border-slate-300 bg-slate-100" aria-label="Map showing the selected or saved location and radius" />
      {selected && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          <span>
            <span className="mr-1 inline-block size-2 rounded-full bg-red-600" />
            Selected position and {radiusM.toLocaleString()} m radius
          </span>
          {points.length > 0 && (
            <span>
              <span className="mr-1 inline-block size-2 rounded-full bg-blue-700" />
              Saved attendance radius
            </span>
          )}
        </div>
      )}
      {tileError && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800">
          <span>
            Map tiles are unavailable. Retry the map or use search and current location; attendance checks remain enforced.
          </span>
          <button
            type="button"
            className="rounded border border-amber-700 px-2 py-1 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            onClick={() => {
              setTileError(false);
              setAttempt((value) => value + 1);
            }}
          >
            Retry map
          </button>
        </div>
      )}
      <p className="text-right text-[10px] text-slate-500">© OpenFreeMap · © OpenStreetMap contributors</p>
    </div>
  );
}

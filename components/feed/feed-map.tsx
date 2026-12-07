"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

import type { FeedMapModel } from "@/lib/feed/list";
import { feedHref, type FeedQuery } from "@/lib/feed/query";
import { cityByKey, REMOTE_PLACE, UNMAPPED_PLACE } from "@/lib/geo/places";
import { cn } from "@/lib/utils";

// OpenFreeMap's light vector style: free, no key and no account. The viewer's browser fetches the
// tiles from it directly; nothing of the user's leaves the app (the pins are drawn on top locally).
const MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";

function placeLabel(key: string): string {
  if (key === REMOTE_PLACE) return "Remote";
  if (key === UNMAPPED_PLACE) return "No mapped place";
  return cityByKey(key)?.name ?? key;
}

function rolesWord(count: number): string {
  return `${count} ${count === 1 ? "role" : "roles"}`;
}

/**
 * The Feed's Map layout: a row of places (every city with roles in the view, Remote and "No mapped
 * place", each a link that narrows the list) and a MapLibre map with a pin per city. The row is the
 * control for the keyboard and screen readers and works without the map; the pins are the same
 * links for a pointer, so they stay out of the tab order.
 */
export function FeedMap({ map, query, className }: { map: FeedMapModel; query: FeedQuery; className?: string }) {
  const total = map.pins.reduce((n, pin) => n + pin.count, 0) + map.remote + map.unmapped;
  const chips = [
    ...map.pins.map((pin) => ({ key: pin.key, label: pin.name, count: pin.count })),
    ...(map.remote > 0 ? [{ key: REMOTE_PLACE, label: "Remote", count: map.remote }] : []),
    ...(map.unmapped > 0 ? [{ key: UNMAPPED_PLACE, label: "No mapped place", count: map.unmapped }] : []),
  ];
  // A place chosen in another view, or by a link, that has no roles here still shows, so it can be cleared.
  if (query.place && !chips.some((chip) => chip.key === query.place)) chips.push({ key: query.place, label: placeLabel(query.place), count: 0 });

  return (
    <section aria-label="Map" className={cn("flex flex-col gap-3", className)}>
      <nav aria-label="Places" className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:thin]">
        <PlaceLink query={query} place={null} label="All places" count={total} />
        {chips.map((chip) => (
          <PlaceLink key={chip.key} query={query} place={chip.key} label={chip.label} count={chip.count} />
        ))}
      </nav>
      <MapCanvas map={map} query={query} />
    </section>
  );
}

function PlaceLink({ query, place, label, count }: { query: FeedQuery; place: string | null; label: string; count: number }) {
  const current = query.place === place;
  return (
    <Link
      href={feedHref(query, { place, cursor: 0, item: null })}
      scroll={false}
      aria-current={current ? "true" : undefined}
      aria-label={`${label}, ${rolesWord(count)}`}
      data-place={place ?? "all"}
      className={cn(
        "inline-flex h-8 flex-none items-center gap-1.5 border px-3 text-sm whitespace-nowrap transition-colors duration-fast ease-standard outline-none focus-visible:ring-2 focus-visible:ring-ring",
        current ? "border-primary bg-primary font-medium text-primary-foreground" : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {label}
      <span className={cn("text-xs tabular-nums", current ? "text-primary-foreground" : "text-text-tertiary")}>{count}</span>
    </Link>
  );
}

const PIN_CLASS =
  "flex min-w-8 h-8 cursor-pointer items-center justify-center rounded-full px-2 text-xs font-semibold tabular-nums shadow-lift transition-transform duration-fast ease-standard motion-safe:hover:scale-110";
const PIN_IDLE = "bg-primary text-primary-foreground";
const PIN_CHOSEN = "bg-card text-foreground ring-2 ring-primary";

function MapCanvas({ map: model, query }: { map: FeedMapModel; query: FeedQuery }) {
  const router = useRouter();
  const box = React.useRef<HTMLDivElement>(null);
  const mapRef = React.useRef<MapLibreMap | null>(null);
  const markers = React.useRef<Marker[]>([]);
  const [state, setState] = React.useState<"loading" | "ready" | "failed">("loading");

  // The map is made once; the pins below are redrawn whenever the model or the chosen place changes.
  React.useEffect(() => {
    let cancelled = false;
    let instance: MapLibreMap | null = null;
    void import("maplibre-gl")
      .then(({ Map, setWorkerUrl }) => {
        if (cancelled || !box.current) return;
        // MapLibre finds its worker next to its own script, which the bundler moves; point it at
        // the worker file, which the bundler copies as a static asset.
        setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());
        instance = new Map({
          container: box.current,
          style: MAP_STYLE,
          center: [-40, 35],
          zoom: 1.4,
          // Our own credits line below replaces MapLibre's, which opens over a phone's whole map.
          attributionControl: false,
          // On touch one finger scrolls the page past the map; two move it.
          cooperativeGestures: window.matchMedia("(pointer: coarse)").matches,
          dragRotate: false,
          pitchWithRotate: false,
        });
        instance.touchZoomRotate.disableRotation();
        // Ready once the style is in: the pins need no tiles, and the tiles fill in on their own.
        instance.once("style.load", () => !cancelled && setState("ready"));
        instance.on("error", (event) => {
          // A tile that fails is not the map failing; only a style that never loads is.
          if (!instance?.isStyleLoaded() && !cancelled) setState((s) => (s === "ready" ? s : "failed"));
          console.warn("Feed map:", event.error?.message);
        });
        mapRef.current = instance;
      })
      .catch(() => !cancelled && setState("failed"));
    return () => {
      cancelled = true;
      markers.current.forEach((m) => m.remove());
      markers.current = [];
      instance?.remove();
      mapRef.current = null;
    };
  }, []);

  React.useEffect(() => {
    const instance = mapRef.current;
    if (!instance || state !== "ready") return;
    let cancelled = false;
    void import("maplibre-gl").then(({ Marker, LngLatBounds }) => {
      if (cancelled) return;
      markers.current.forEach((m) => m.remove());
      markers.current = model.pins.map((pin) => {
        const chosen = query.place === pin.key;
        const el = document.createElement("button");
        el.type = "button";
        // The Places row above holds the same choices for the keyboard and screen readers.
        el.tabIndex = -1;
        el.setAttribute("aria-hidden", "true");
        el.title = `${pin.name}, ${rolesWord(pin.count)}`;
        el.dataset.pin = pin.key;
        el.className = cn(PIN_CLASS, chosen ? PIN_CHOSEN : PIN_IDLE);
        el.textContent = String(pin.count);
        el.addEventListener("click", () => {
          router.push(feedHref(query, { place: chosen ? null : pin.key, cursor: 0, item: null }), { scroll: false });
        });
        return new Marker({ element: el }).setLngLat([pin.lng, pin.lat]).addTo(instance);
      });
      const chosen = model.pins.find((pin) => pin.key === query.place);
      if (chosen) instance.easeTo({ center: [chosen.lng, chosen.lat], zoom: Math.max(instance.getZoom(), 6), duration: reducedMotion() ? 0 : 400 });
      else if (model.pins.length === 1) instance.jumpTo({ center: [model.pins[0].lng, model.pins[0].lat], zoom: 6 });
      else if (model.pins.length > 1) {
        const bounds = new LngLatBounds();
        for (const pin of model.pins) bounds.extend([pin.lng, pin.lat]);
        instance.fitBounds(bounds, { padding: 48, maxZoom: 7, duration: 0 });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [model, query, router, state]);

  return (
    <div className="relative h-80 overflow-hidden rounded-well border bg-card lg:h-160">
      {/* The light tiles, turned for the dark theme: invert and a half-turn of hue keep water blue-grey. */}
      <div ref={box} className="size-full dark:[&_.maplibregl-canvas]:[filter:invert(1)_hue-rotate(180deg)_brightness(0.9)]" />
      {/* Always mounted, so a screen reader hears the text change to the failure. */}
      <p
        role="status"
        className={cn(
          "pointer-events-none absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted-foreground",
          state === "ready" && "sr-only",
        )}
      >
        {state === "failed" ? "The map could not load. The places above still narrow the list." : state === "loading" ? "Loading the map" : ""}
      </p>
      <p className="absolute right-1 bottom-1 rounded-sm bg-card/85 px-1.5 text-xs text-muted-foreground">
        {CREDITS.map((credit, i) => (
          <React.Fragment key={credit.href}>
            {i > 0 ? " · " : null}
            <a href={credit.href} target="_blank" rel="noreferrer" className="inline-block py-1 hover:text-foreground hover:underline">
              {credit.label}
            </a>
          </React.Fragment>
        ))}
      </p>
    </div>
  );
}

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// The tile and data credits OpenFreeMap asks for, shown whole and always.
const CREDITS = [
  { label: "OpenFreeMap", href: "https://openfreemap.org" },
  { label: "© OpenMapTiles", href: "https://www.openmaptiles.org/" },
  { label: "© OpenStreetMap", href: "https://www.openstreetmap.org/copyright" },
];

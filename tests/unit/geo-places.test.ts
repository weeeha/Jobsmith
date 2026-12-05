import { describe, expect, it } from "vitest";

import { mapModel } from "@/lib/feed/list";
import { CITIES, cityByKey, cityIn, isPlaceKey, placeKey, rolePlace } from "@/lib/geo/places";

describe("cityIn", () => {
  it("finds the city a location names, by name or another spelling, as whole words only", () => {
    expect(cityIn("Berlin, Germany")?.key).toBe("berlin");
    expect(cityIn("Montréal, QC")?.key).toBe("montreal");
    expect(cityIn("Greater Toronto Area")?.key).toBe("toronto");
    expect(cityIn("SF Bay Area")?.key).toBe("san-francisco");
    expect(cityIn("Berlingen")).toBeNull();
  });

  it("prefers the longer spelling and the earliest city in the text", () => {
    expect(cityIn("Cambridge, MA")?.key).toBe("cambridge-ma");
    expect(cityIn("Cambridge, UK")?.key).toBe("cambridge-uk");
    expect(cityIn("Toronto or Montreal")?.key).toBe("toronto");
  });
});

describe("rolePlace", () => {
  it("puts a remote role in Remote even when it names a city, and an unknown place in No mapped place", () => {
    expect(placeKey(rolePlace({ location: "Berlin", workMode: "remote" }))).toBe("remote");
    expect(placeKey(rolePlace({ location: "Berlin", workMode: "hybrid" }))).toBe("berlin");
    expect(placeKey(rolePlace({ location: "Remote, Europe", workMode: null }))).toBe("remote");
    expect(placeKey(rolePlace({ location: "Atlantis", workMode: "onsite" }))).toBe("elsewhere");
    expect(placeKey(rolePlace({ location: null, workMode: null }))).toBe("elsewhere");
  });

  it("knows its own keys and nothing else", () => {
    expect(isPlaceKey("berlin")).toBe(true);
    expect(isPlaceKey("remote")).toBe(true);
    expect(isPlaceKey("elsewhere")).toBe(true);
    expect(isPlaceKey("atlantis")).toBe(false);
  });

  it("has one entry per key, each with a real coordinate", () => {
    expect(new Set(CITIES.map((c) => c.key)).size).toBe(CITIES.length);
    for (const city of CITIES) {
      expect(Math.abs(city.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(city.lng)).toBeLessThanOrEqual(180);
      expect(cityByKey(city.key)).toBe(city);
    }
  });
});

describe("mapModel", () => {
  it("counts roles per city, most first then by name, and counts remote and unmapped roles apart", () => {
    const places = [
      { location: "Toronto", workMode: "hybrid" as const },
      { location: "Berlin", workMode: "onsite" as const },
      { location: "Berlin", workMode: "hybrid" as const },
      { location: "Amsterdam", workMode: null },
      { location: "Anywhere", workMode: "remote" as const },
      { location: "Atlantis", workMode: null },
    ].map(rolePlace);
    const model = mapModel(places);
    expect(model.pins.map((p) => [p.key, p.count])).toEqual([
      ["berlin", 2],
      ["amsterdam", 1],
      ["toronto", 1],
    ]);
    expect(model.remote).toBe(1);
    expect(model.unmapped).toBe(1);
  });
});

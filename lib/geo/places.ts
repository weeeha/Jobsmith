import type { WorkMode } from "@/lib/pipeline/values";

// Where a role sits on the Feed's map. A posting names its place as free text ("Berlin, Germany",
// "Toronto, ON", "Remote, Europe"), so the map reads it against this list of cities instead of a
// geocoding service: nothing leaves the server, nothing is stored, and the same text always lands
// on the same pin. A place the list does not know goes to "No mapped place" under the map, so no
// role is lost. Coordinates are city centres, to two decimals (about a kilometre), which is all a
// pin at city zoom needs.

export type City = {
  key: string;
  name: string;
  lat: number;
  lng: number;
  /** Other ways a posting writes it, lower case. The name itself is always tried. */
  aka?: readonly string[];
};

export const CITIES: readonly City[] = [
  // Canada
  { key: "toronto", name: "Toronto", lat: 43.65, lng: -79.38, aka: ["gta", "greater toronto area"] },
  { key: "montreal", name: "Montreal", lat: 45.5, lng: -73.57, aka: ["montréal"] },
  { key: "vancouver", name: "Vancouver", lat: 49.28, lng: -123.12 },
  { key: "ottawa", name: "Ottawa", lat: 45.42, lng: -75.7 },
  { key: "calgary", name: "Calgary", lat: 51.05, lng: -114.07 },
  { key: "edmonton", name: "Edmonton", lat: 53.55, lng: -113.49 },
  { key: "waterloo", name: "Waterloo", lat: 43.46, lng: -80.52, aka: ["kitchener-waterloo", "kitchener"] },
  { key: "quebec-city", name: "Quebec City", lat: 46.81, lng: -71.21, aka: ["québec city", "quebec, qc"] },
  { key: "winnipeg", name: "Winnipeg", lat: 49.9, lng: -97.14 },
  { key: "halifax", name: "Halifax", lat: 44.65, lng: -63.58 },
  { key: "victoria", name: "Victoria, BC", lat: 48.43, lng: -123.37, aka: ["victoria, british columbia"] },
  // United States
  { key: "new-york", name: "New York", lat: 40.71, lng: -74.01, aka: ["new york city", "nyc", "brooklyn", "manhattan"] },
  { key: "san-francisco", name: "San Francisco", lat: 37.77, lng: -122.42, aka: ["bay area", "sf bay area"] },
  { key: "oakland", name: "Oakland", lat: 37.8, lng: -122.27 },
  { key: "san-jose", name: "San Jose", lat: 37.34, lng: -121.89 },
  { key: "palo-alto", name: "Palo Alto", lat: 37.44, lng: -122.14 },
  { key: "mountain-view", name: "Mountain View", lat: 37.39, lng: -122.08 },
  { key: "menlo-park", name: "Menlo Park", lat: 37.45, lng: -122.18 },
  { key: "sunnyvale", name: "Sunnyvale", lat: 37.37, lng: -122.04 },
  { key: "los-angeles", name: "Los Angeles", lat: 34.05, lng: -118.24, aka: ["santa monica"] },
  { key: "san-diego", name: "San Diego", lat: 32.72, lng: -117.16 },
  { key: "seattle", name: "Seattle", lat: 47.61, lng: -122.33 },
  { key: "bellevue", name: "Bellevue", lat: 47.61, lng: -122.2 },
  { key: "portland", name: "Portland", lat: 45.52, lng: -122.68 },
  { key: "boston", name: "Boston", lat: 42.36, lng: -71.06 },
  { key: "cambridge-ma", name: "Cambridge, MA", lat: 42.37, lng: -71.11, aka: ["cambridge, ma", "cambridge, massachusetts"] },
  { key: "chicago", name: "Chicago", lat: 41.88, lng: -87.63 },
  { key: "austin", name: "Austin", lat: 30.27, lng: -97.74 },
  { key: "dallas", name: "Dallas", lat: 32.78, lng: -96.8 },
  { key: "houston", name: "Houston", lat: 29.76, lng: -95.37 },
  { key: "denver", name: "Denver", lat: 39.74, lng: -104.99 },
  { key: "boulder", name: "Boulder", lat: 40.01, lng: -105.27 },
  { key: "atlanta", name: "Atlanta", lat: 33.75, lng: -84.39 },
  { key: "miami", name: "Miami", lat: 25.76, lng: -80.19 },
  { key: "washington-dc", name: "Washington, DC", lat: 38.91, lng: -77.04, aka: ["washington, dc", "washington dc", "washington, d.c."] },
  { key: "philadelphia", name: "Philadelphia", lat: 39.95, lng: -75.17 },
  { key: "pittsburgh", name: "Pittsburgh", lat: 40.44, lng: -80 },
  { key: "minneapolis", name: "Minneapolis", lat: 44.98, lng: -93.27 },
  { key: "detroit", name: "Detroit", lat: 42.33, lng: -83.05 },
  { key: "salt-lake-city", name: "Salt Lake City", lat: 40.76, lng: -111.89 },
  { key: "phoenix", name: "Phoenix", lat: 33.45, lng: -112.07 },
  { key: "raleigh", name: "Raleigh", lat: 35.78, lng: -78.64, aka: ["durham", "research triangle"] },
  { key: "nashville", name: "Nashville", lat: 36.16, lng: -86.78 },
  // Latin America
  { key: "mexico-city", name: "Mexico City", lat: 19.43, lng: -99.13, aka: ["cdmx", "ciudad de méxico"] },
  { key: "sao-paulo", name: "São Paulo", lat: -23.55, lng: -46.63, aka: ["sao paulo"] },
  { key: "buenos-aires", name: "Buenos Aires", lat: -34.6, lng: -58.38 },
  { key: "bogota", name: "Bogotá", lat: 4.71, lng: -74.07, aka: ["bogota"] },
  // Europe
  { key: "london", name: "London", lat: 51.51, lng: -0.13 },
  { key: "cambridge-uk", name: "Cambridge", lat: 52.21, lng: 0.12 },
  { key: "manchester", name: "Manchester", lat: 53.48, lng: -2.24 },
  { key: "edinburgh", name: "Edinburgh", lat: 55.95, lng: -3.19 },
  { key: "dublin", name: "Dublin", lat: 53.35, lng: -6.26 },
  { key: "paris", name: "Paris", lat: 48.86, lng: 2.35 },
  { key: "berlin", name: "Berlin", lat: 52.52, lng: 13.4 },
  { key: "munich", name: "Munich", lat: 48.14, lng: 11.58, aka: ["münchen", "muenchen"] },
  { key: "hamburg", name: "Hamburg", lat: 53.55, lng: 9.99 },
  { key: "frankfurt", name: "Frankfurt", lat: 50.11, lng: 8.68 },
  { key: "cologne", name: "Cologne", lat: 50.94, lng: 6.96, aka: ["köln", "koeln"] },
  { key: "amsterdam", name: "Amsterdam", lat: 52.37, lng: 4.9 },
  { key: "rotterdam", name: "Rotterdam", lat: 51.92, lng: 4.48 },
  { key: "brussels", name: "Brussels", lat: 50.85, lng: 4.35, aka: ["bruxelles"] },
  { key: "zurich", name: "Zurich", lat: 47.38, lng: 8.54, aka: ["zürich"] },
  { key: "geneva", name: "Geneva", lat: 46.2, lng: 6.14, aka: ["genève"] },
  { key: "vienna", name: "Vienna", lat: 48.21, lng: 16.37, aka: ["wien"] },
  { key: "prague", name: "Prague", lat: 50.08, lng: 14.44, aka: ["praha"] },
  { key: "warsaw", name: "Warsaw", lat: 52.23, lng: 21.01, aka: ["warszawa"] },
  { key: "krakow", name: "Kraków", lat: 50.06, lng: 19.94, aka: ["krakow", "cracow"] },
  { key: "copenhagen", name: "Copenhagen", lat: 55.68, lng: 12.57, aka: ["københavn"] },
  { key: "stockholm", name: "Stockholm", lat: 59.33, lng: 18.07 },
  { key: "oslo", name: "Oslo", lat: 59.91, lng: 10.75 },
  { key: "helsinki", name: "Helsinki", lat: 60.17, lng: 24.94 },
  { key: "tallinn", name: "Tallinn", lat: 59.44, lng: 24.75 },
  { key: "riga", name: "Riga", lat: 56.95, lng: 24.11 },
  { key: "vilnius", name: "Vilnius", lat: 54.69, lng: 25.28 },
  { key: "madrid", name: "Madrid", lat: 40.42, lng: -3.7 },
  { key: "barcelona", name: "Barcelona", lat: 41.39, lng: 2.17 },
  { key: "lisbon", name: "Lisbon", lat: 38.72, lng: -9.14, aka: ["lisboa"] },
  { key: "porto", name: "Porto", lat: 41.15, lng: -8.61 },
  { key: "milan", name: "Milan", lat: 45.46, lng: 9.19, aka: ["milano"] },
  { key: "rome", name: "Rome", lat: 41.9, lng: 12.5, aka: ["roma"] },
  { key: "athens", name: "Athens", lat: 37.98, lng: 23.73 },
  { key: "budapest", name: "Budapest", lat: 47.5, lng: 19.04 },
  { key: "bucharest", name: "Bucharest", lat: 44.43, lng: 26.1 },
  { key: "kyiv", name: "Kyiv", lat: 50.45, lng: 30.52, aka: ["kiev"] },
  { key: "istanbul", name: "Istanbul", lat: 41.01, lng: 28.98 },
  // Middle East, Africa, Asia, Oceania
  { key: "tel-aviv", name: "Tel Aviv", lat: 32.09, lng: 34.78 },
  { key: "dubai", name: "Dubai", lat: 25.2, lng: 55.27 },
  { key: "cairo", name: "Cairo", lat: 30.04, lng: 31.24 },
  { key: "lagos", name: "Lagos", lat: 6.52, lng: 3.38 },
  { key: "nairobi", name: "Nairobi", lat: -1.29, lng: 36.82 },
  { key: "cape-town", name: "Cape Town", lat: -33.92, lng: 18.42 },
  { key: "bangalore", name: "Bangalore", lat: 12.97, lng: 77.59, aka: ["bengaluru"] },
  { key: "mumbai", name: "Mumbai", lat: 19.08, lng: 72.88 },
  { key: "delhi", name: "Delhi", lat: 28.61, lng: 77.21, aka: ["new delhi", "gurgaon", "gurugram", "noida"] },
  { key: "hyderabad", name: "Hyderabad", lat: 17.39, lng: 78.49 },
  { key: "singapore", name: "Singapore", lat: 1.35, lng: 103.82 },
  { key: "hong-kong", name: "Hong Kong", lat: 22.32, lng: 114.17 },
  { key: "shanghai", name: "Shanghai", lat: 31.23, lng: 121.47 },
  { key: "beijing", name: "Beijing", lat: 39.9, lng: 116.41 },
  { key: "seoul", name: "Seoul", lat: 37.57, lng: 126.98 },
  { key: "tokyo", name: "Tokyo", lat: 35.68, lng: 139.69 },
  { key: "taipei", name: "Taipei", lat: 25.03, lng: 121.57 },
  { key: "manila", name: "Manila", lat: 14.6, lng: 120.98 },
  { key: "jakarta", name: "Jakarta", lat: -6.21, lng: 106.85 },
  { key: "sydney", name: "Sydney", lat: -33.87, lng: 151.21 },
  { key: "melbourne", name: "Melbourne", lat: -37.81, lng: 144.96 },
  { key: "brisbane", name: "Brisbane", lat: -27.47, lng: 153.03 },
  { key: "auckland", name: "Auckland", lat: -36.85, lng: 174.76 },
];

export const REMOTE_PLACE = "remote";
export const UNMAPPED_PLACE = "elsewhere";

/** Where a role goes: a city on the map, the Remote button, or "No mapped place". */
export type RolePlace = { kind: "city"; city: City } | { kind: "remote" } | { kind: "unmapped" };

const CITY_BY_KEY = new Map(CITIES.map((city) => [city.key, city]));
export const cityByKey = (key: string): City | undefined => CITY_BY_KEY.get(key);

// Every spelling, longest first, so "cambridge, ma" wins over "cambridge" and "new york city"
// over "new york". Each one matches only as whole words.
const NEEDLES: { text: string; city: City }[] = CITIES.flatMap((city) =>
  [city.name.toLowerCase(), ...(city.aka ?? [])].map((text) => ({ text, city })),
).sort((a, b) => b.text.length - a.text.length);

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PATTERNS = NEEDLES.map(({ text, city }) => ({ city, re: new RegExp(`(^|[^\\p{L}])${escape(text)}($|[^\\p{L}])`, "u") }));

/** The first city a location names, reading it left to right, or null. */
export function cityIn(location: string): City | null {
  const text = location.toLowerCase();
  let best: { city: City; at: number } | null = null;
  for (const { city, re } of PATTERNS) {
    const match = re.exec(text);
    if (!match) continue;
    const at = match.index + match[1].length;
    // Earliest in the text wins; at the same spot the longer spelling (sorted first) stays.
    if (!best || at < best.at) best = { city, at };
  }
  return best?.city ?? null;
}

const REMOTE_WORD = /(^|[^\p{L}])remote($|[^\p{L}])/u;

/**
 * Where a role sits on the map. A remote role goes to the Remote button even when it names a
 * country or a city ("Remote, Canada"), because the role has no office to pin. Any other role is
 * pinned at the first city its location names; without one it is "No mapped place".
 */
export function rolePlace(role: { location: string | null; workMode: WorkMode | null }): RolePlace {
  const location = role.location?.trim() ?? "";
  if (role.workMode === "remote") return { kind: "remote" };
  const city = location === "" ? null : cityIn(location);
  if (city) return { kind: "city", city };
  if (REMOTE_WORD.test(location.toLowerCase())) return { kind: "remote" };
  return { kind: "unmapped" };
}

/** The key a place filter uses in the URL: a city key, "remote" or "elsewhere". */
export function placeKey(place: RolePlace): string {
  return place.kind === "city" ? place.city.key : place.kind === "remote" ? REMOTE_PLACE : UNMAPPED_PLACE;
}

export function isPlaceKey(value: string): boolean {
  return value === REMOTE_PLACE || value === UNMAPPED_PLACE || CITY_BY_KEY.has(value);
}

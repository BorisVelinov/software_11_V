export interface City {
  slug: string;
  name: string;
  lat: number;
  lng: number;
}

export const CITIES: City[] = [
  { slug: "sofia", name: "София", lat: 42.6977, lng: 23.3219 },
  { slug: "plovdiv", name: "Пловдив", lat: 42.1354, lng: 24.7453 },
  { slug: "varna", name: "Варна", lat: 43.2141, lng: 27.9147 },
  { slug: "burgas", name: "Бургас", lat: 42.5048, lng: 27.4626 },
  { slug: "ruse", name: "Русе", lat: 43.8356, lng: 25.9657 },
  { slug: "stara-zagora", name: "Стара Загора", lat: 42.4258, lng: 25.6345 },
  { slug: "pleven", name: "Плевен", lat: 43.417, lng: 24.6067 },
  { slug: "veliko-tarnovo", name: "Велико Търново", lat: 43.0757, lng: 25.6172 },
  { slug: "blagoevgrad", name: "Благоевград", lat: 42.0116, lng: 23.0946 },
  { slug: "shumen", name: "Шумен", lat: 43.2712, lng: 26.9361 },
  { slug: "dobrich", name: "Добрич", lat: 43.5726, lng: 27.8273 },
  { slug: "haskovo", name: "Хасково", lat: 41.9344, lng: 25.5555 },
];

export const POPULAR_ROUTE_SLUGS = [
  "sofia-plovdiv",
  "sofia-varna",
  "sofia-burgas",
  "varna-burgas",
  "plovdiv-sofia",
  "sofia-ruse",
  "sofia-veliko-tarnovo",
  "sofia-blagoevgrad",
];

export function parseRouteSlug(slug: string): [City, City] | null {
  for (const from of CITIES) {
    if (!slug.startsWith(`${from.slug}-`)) continue;
    const to = CITIES.find((city) => city.slug === slug.slice(from.slug.length + 1));
    if (to && to !== from) return [from, to];
  }
  return null;
}

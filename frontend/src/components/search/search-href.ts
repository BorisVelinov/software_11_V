import { queryString } from "@/lib/api-client";

import type { PlaceValue } from "./place-input";

export interface SearchValues {
  from: PlaceValue | null;
  to: PlaceValue | null;
  date: string;
  seats: number;
}

export const emptySearch: SearchValues = { from: null, to: null, date: "", seats: 1 };

export function searchHref({ from, to, date, seats }: SearchValues): string {
  return `/search${queryString({
    fromName: from?.name,
    fromLat: from?.lat,
    fromLng: from?.lng,
    toName: to?.name,
    toLat: to?.lat,
    toLng: to?.lng,
    date,
    seats,
  })}`;
}

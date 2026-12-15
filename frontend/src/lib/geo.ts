/** Помощни функции само за изобразяване; изчисленията са в бекенда. */
export type LngLat = [number, number];

/** Декодира polyline (precision 5) до [lng, lat] двойки. */
export function decodePolyline(encoded: string): LngLat[] {
  const points: LngLat[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < encoded.length) {
    lat += next();
    lng += next();
    points.push([lng / 1e5, lat / 1e5]);
  }
  return points;
}

function nearestIndex(line: LngLat[], [lng, lat]: LngLat): number {
  let best = 0;
  let bestDistance = Infinity;
  line.forEach(([x, y], i) => {
    const distance = ((x - lng) * Math.cos((lat * Math.PI) / 180)) ** 2 + (y - lat) ** 2;
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
}

/** Частта от маршрута между две точки. */
export function sliceLine(line: LngLat[], from: LngLat, to: LngLat): LngLat[] {
  const start = nearestIndex(line, from);
  const end = nearestIndex(line, to);
  return start < end ? line.slice(start, end + 1) : [];
}

"""Геометрия. Разстоянията винаги се смятат в метрична проекция (UTM 35N)."""

import math
from collections.abc import Sequence

import polyline
import pygeohash
from pyproj import Transformer
from shapely.geometry import LineString, Point

LatLng = tuple[float, float]

GEOHASH_PRECISION = 5
SAMPLE_STEP_M = 2000
MAX_ROUTE_POINTS = 500
# Клетка с прецизност 5 е около 0.044° x 0.044°; стъпка под това покрива всяка клетка.
CELL_STEP_DEG = 0.04

_to_utm = Transformer.from_crs("EPSG:4326", "EPSG:32635", always_xy=True)
_to_wgs = Transformer.from_crs("EPSG:32635", "EPSG:4326", always_xy=True)


def decode(encoded: str, precision: int = 5) -> list[LatLng]:
    return [(float(lat), float(lng)) for lat, lng in polyline.decode(encoded, precision)]


def encode(points: Sequence[LatLng]) -> str:
    return str(polyline.encode(list(points), 5))


def metric_point(lat: float, lng: float) -> Point:
    return Point(*_to_utm.transform(lng, lat))


def metric_line(points: Sequence[LatLng]) -> LineString:
    xs, ys = _to_utm.transform([p[1] for p in points], [p[0] for p in points])
    return LineString(list(zip(xs, ys, strict=True)))


def distance_km(a: LatLng, b: LatLng) -> float:
    return float(metric_point(*a).distance(metric_point(*b))) / 1000


def simplify_route(points: Sequence[LatLng], max_points: int = MAX_ROUTE_POINTS) -> list[LatLng]:
    if len(points) <= max_points:
        return list(points)
    line = metric_line(points)
    tolerance = 10.0
    simplified = line.simplify(tolerance)
    while len(simplified.coords) > max_points:
        tolerance *= 1.5
        simplified = line.simplify(tolerance)
    xs, ys = zip(*simplified.coords, strict=True)
    lngs, lats = _to_wgs.transform(xs, ys)
    return [(round(lat, 5), round(lng, 5)) for lat, lng in zip(lats, lngs, strict=True)]


def geohash(lat: float, lng: float) -> str:
    return str(pygeohash.encode(lat, lng, precision=GEOHASH_PRECISION))


def route_geohashes(points: Sequence[LatLng]) -> list[str]:
    """Уникалните клетки за точки на всеки ~2 км по маршрута (и в двата края)."""
    line = metric_line(points)
    steps = max(1, math.ceil(line.length / SAMPLE_STEP_M))
    samples = [line.interpolate(line.length * i / steps) for i in range(steps + 1)]
    lngs, lats = _to_wgs.transform([s.x for s in samples], [s.y for s in samples])
    return list(dict.fromkeys(geohash(lat, lng) for lat, lng in zip(lats, lngs, strict=True)))


def covering_geohashes(lat: float, lng: float, radius_km: float) -> list[str]:
    """Клетките, които покриват кръг около точката (поне клетката и 8-те съседни)."""
    d_lat = max(radius_km / 111.32, CELL_STEP_DEG)
    d_lng = max(radius_km / (111.32 * math.cos(math.radians(lat))), CELL_STEP_DEG)
    lat_steps = math.ceil(d_lat / CELL_STEP_DEG)
    lng_steps = math.ceil(d_lng / CELL_STEP_DEG)
    cells = [geohash(lat, lng)]
    for i in range(-lat_steps, lat_steps + 1):
        for j in range(-lng_steps, lng_steps + 1):
            cells.append(geohash(lat + d_lat * i / lat_steps, lng + d_lng * j / lng_steps))
    return list(dict.fromkeys(cells))

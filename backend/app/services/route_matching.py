"""Дали търсените точки лежат по маршрута на пътуване, в правилната посока."""

from collections.abc import Sequence
from dataclasses import dataclass

from shapely.geometry import LineString

from app.schemas.trip import Stop, Trip
from app.services import geo

SNAP_TOLERANCE_KM = 3.0
EXACT_TOLERANCE_KM = 5.0


@dataclass(frozen=True)
class Match:
    from_stop_index: int
    to_stop_index: int
    pickup_offset_min: int
    dropoff_offset_min: int
    pickup_detour_km: float
    dropoff_detour_km: float
    exact: bool


def legs(start: int, end: int) -> list[str]:
    return [f"{i}-{i + 1}" for i in range(start, end)]


def seats_available(trip: Trip, start: int, end: int) -> int:
    return min(trip.segment_seats.get(key, 0) for key in legs(start, end))


def stop_positions_m(line: LineString, stops: Sequence[Stop]) -> list[float]:
    total = stops[-1].distance_km
    return [line.length * stop.distance_km / total if total else 0 for stop in stops]


def eta_offset_min(stops: Sequence[Stop], positions: Sequence[float], position: float) -> int:
    for i in range(len(stops) - 1):
        if position <= positions[i + 1]:
            span = positions[i + 1] - positions[i]
            share = max(0.0, (position - positions[i]) / span) if span else 0.0
            start = stops[i].eta_offset_min
            return round(start + share * (stops[i + 1].eta_offset_min - start))
    return stops[-1].eta_offset_min


def match_trip(
    trip: Trip, origin: geo.LatLng, destination: geo.LatLng, radius_km: float
) -> Match | None:
    line = geo.metric_line(geo.decode(trip.route_geometry))
    origin_point = geo.metric_point(*origin)
    destination_point = geo.metric_point(*destination)
    pickup_distance = line.distance(origin_point) / 1000
    dropoff_distance = line.distance(destination_point) / 1000
    if pickup_distance > radius_km or dropoff_distance > radius_km:
        return None

    pickup = line.project(origin_point)
    dropoff = line.project(destination_point)
    if dropoff - pickup < 1000:  # обратна посока или твърде къса отсечка
        return None

    stops = trip.stops
    positions = stop_positions_m(line, stops)
    tolerance = min(radius_km, SNAP_TOLERANCE_KM) * 1000
    last = len(stops) - 1
    start = max((i for i in range(last) if positions[i] <= pickup + tolerance), default=0)
    end = next((j for j in range(start + 1, last + 1) if positions[j] >= dropoff - tolerance), last)

    exact = (
        start == 0
        and end == last
        and geo.distance_km(origin, (stops[0].lat, stops[0].lng)) <= EXACT_TOLERANCE_KM
        and geo.distance_km(destination, (stops[-1].lat, stops[-1].lng)) <= EXACT_TOLERANCE_KM
    )
    return Match(
        from_stop_index=start,
        to_stop_index=end,
        pickup_offset_min=eta_offset_min(stops, positions, pickup),
        dropoff_offset_min=eta_offset_min(stops, positions, dropoff),
        pickup_detour_km=round(pickup_distance, 1),
        dropoff_detour_km=round(dropoff_distance, 1),
        exact=exact,
    )

from datetime import date

from fastapi import APIRouter, Depends, Request

from app.api.deps import get_db
from app.core.rate_limit import limiter
from app.core.security import CurrentUser, get_current_user, get_optional_user
from app.repositories.base import Database
from app.schemas.common import Lat, Lng, Ok
from app.schemas.search import (
    SavedSearch,
    SavedSearchInput,
    SavedSearchList,
    SearchQuery,
    SearchResponse,
    SortBy,
)
from app.services.saved_searches import SavedSearchService
from app.services.search import SearchService

router = APIRouter(prefix="/api", tags=["search"])


@router.get("/search", response_model=SearchResponse)
@limiter.limit("60/minute")
def search(
    request: Request,
    from_lat: Lat,
    from_lng: Lng,
    to_lat: Lat,
    to_lng: Lng,
    date: date | None = None,
    seats: int = 1,
    radius_km: int | None = None,
    sort: SortBy = SortBy.DEPARTURE,
    instant_only: bool = False,
    max_two_back: bool = False,
    no_smoking: bool = False,
    pets_allowed: bool = False,
    verified_only: bool = False,
    hour_from: int | None = None,
    hour_to: int | None = None,
    viewer: CurrentUser | None = Depends(get_optional_user),
    db: Database = Depends(get_db),
) -> SearchResponse:
    query = SearchQuery.model_validate(
        {
            "from_lat": from_lat,
            "from_lng": from_lng,
            "to_lat": to_lat,
            "to_lng": to_lng,
            "date": date,
            "seats": seats,
            "radius_km": radius_km,
            "sort": sort,
            "instant_only": instant_only,
            "max_two_back": max_two_back,
            "no_smoking": no_smoking,
            "pets_allowed": pets_allowed,
            "verified_only": verified_only,
            "hour_from": hour_from,
            "hour_to": hour_to,
        }
    )
    return SearchService(db).search(query, viewer.uid if viewer else None)


@router.get("/saved-searches", response_model=SavedSearchList)
def list_saved(
    user: CurrentUser = Depends(get_current_user), db: Database = Depends(get_db)
) -> SavedSearchList:
    return SavedSearchList(items=SavedSearchService(db).list_for(user.uid))


@router.post("/saved-searches", response_model=SavedSearch, status_code=201)
def create_saved(
    data: SavedSearchInput,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> SavedSearch:
    return SavedSearchService(db).create(user.uid, data)


@router.delete("/saved-searches/{search_id}", response_model=Ok)
def delete_saved(
    search_id: str,
    user: CurrentUser = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Ok:
    SavedSearchService(db).delete(user.uid, search_id)
    return Ok()

"""Curated event directory. No scraping or claims of automatic live detection."""
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, model_validator

CATALOG_PATH = Path(__file__).parent / "event_catalog.json"
router = APIRouter(prefix="/api/v2/events", tags=["Event directory"])


class Source(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(pattern=r"^[a-z0-9-]{1,60}$")
    provider: Literal["youtube", "kick"]
    target: str
    language: str = Field(min_length=1, max_length=40)
    label: str = Field(min_length=1, max_length=100)
    status: Literal["unverified", "live", "offline", "replay"] = "unverified"
    checkedAt: datetime | None = None

    @model_validator(mode="after")
    def validate_target(self):
        pattern = r"[a-zA-Z0-9_-]{11}" if self.provider == "youtube" else r"[a-zA-Z0-9_-]{1,50}"
        if not re.fullmatch(pattern, self.target):
            raise ValueError("Invalid provider target")
        if self.checkedAt and self.checkedAt.tzinfo is None:
            raise ValueError("checkedAt must include timezone")
        if self.status in {"live", "offline"} and self.checkedAt is None:
            raise ValueError("Live/offline assertions need checkedAt evidence time")
        return self


class Event(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(pattern=r"^[a-z0-9-]{1,60}$")
    game: Literal["dota2", "lol"]
    title: str = Field(min_length=1, max_length=180)
    tournament: str = Field(max_length=150)
    teams: list[str] = Field(default_factory=list, max_length=2)
    kind: Literal["match", "channel", "highlights"]
    status: Literal["unknown", "live", "upcoming", "finished", "replay"]
    startsAt: datetime | None = None
    checkedAt: datetime | None = None
    referenceUrl: str
    note: str = Field(max_length=500)
    sources: list[Source] = Field(min_length=1, max_length=10)

    @model_validator(mode="after")
    def validate_event(self):
        if not self.referenceUrl.startswith("https://"):
            raise ValueError("Reference must use HTTPS")
        for value in (self.startsAt, self.checkedAt):
            if value and value.tzinfo is None:
                raise ValueError("Dates must include timezone")
        if self.status == "live" and self.checkedAt is None:
            raise ValueError("LIVE needs checkedAt evidence time")
        if self.status == "upcoming" and self.startsAt is None:
            raise ValueError("Upcoming event needs a start time")
        if len({s.id for s in self.sources}) != len(self.sources):
            raise ValueError("Duplicate source ID")
        return self


def load_catalog():
    data = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    events = [Event.model_validate(item) for item in data["events"]]
    if len({item.id for item in events}) != len(events):
        raise ValueError("Duplicate event ID")
    return events


def public_event(event: Event):
    result = event.model_dump(mode="json")
    now = datetime.now(timezone.utc)
    def fresh(value):
        return value is not None and 0 <= (now - value).total_seconds() <= 900
    if event.status == "live" and not fresh(event.checkedAt):
        result["status"] = "unknown"
    if event.status == "upcoming" and event.startsAt and event.startsAt <= now:
        result["status"] = "unknown"  # A schedule does not prove a match is live.
    for source, output in zip(event.sources, result["sources"]):
        if source.status in {"live", "offline"} and not fresh(source.checkedAt):
            output["status"] = "unverified"
        output["webUrl"] = (f"https://www.youtube.com/watch?v={source.target}" if source.provider == "youtube"
                            else f"https://kick.com/{source.target}")
    return result


@router.get("")
async def event_list(game: Literal["dota2", "lol"] | None = None,
                     status: Literal["live", "upcoming", "replay", "unknown", "finished"] | None = None,
                     q: str = Query("", max_length=100)):
    try:
        events = [public_event(item) for item in load_catalog()]
    except (ValueError, KeyError, OSError):
        raise HTTPException(503, "Event catalog is invalid. Run scripts/validate_events.py") from None
    filtered = [item for item in events if (not game or item["game"] == game) and (not status or item["status"] == status)
                and q.casefold() in " ".join([item["title"], item["tournament"], *item["teams"]]).casefold()]
    return {"schemaVersion": 1, "mode": "curated", "automaticLiveDetection": False,
            "generatedAt": datetime.now(timezone.utc).isoformat(), "events": filtered}


@router.get("/{event_id}")
async def event_detail(event_id: str):
    payload = await event_list(q="")
    for item in payload["events"]:
        if item["id"] == event_id:
            return item
    raise HTTPException(404, "Event not found")

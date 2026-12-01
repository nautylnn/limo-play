from datetime import date
from pathlib import Path

from pydantic import HttpUrl

from .models import CamelModel, MediaType, SearchResponse


class Topic(CamelModel):
    id: str
    title: str
    category: str
    summary: str
    queries: dict[MediaType, str]
    music_context: bool
    reference_label: str
    reference_url: HttpUrl


class TopicCatalog(CamelModel):
    reviewed_on: date
    topics: list[Topic]


class TopicContent(CamelModel):
    sources: dict[MediaType, SearchResponse]


catalog = TopicCatalog.model_validate_json(Path(__file__).with_name("topic_catalog.json").read_bytes())
topics_by_id = {topic.id: topic for topic in catalog.topics}

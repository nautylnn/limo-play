import httpx
import asyncio

from app.models import MediaCard, MediaType
from app.providers import enrich_youtube, youtube_duration
from app.settings import Settings


def test_iso_duration():
    assert youtube_duration('PT3M') == 180
    assert youtube_duration('PT1H2M3S') == 3723
    assert youtube_duration('P1DT2H') == 93600
    for invalid in ['', 'PT0S', 'PT', 'invalid', '-5']:
        assert youtube_duration(invalid) is None


def test_optional_duration_enrichment_preserves_cards_on_failure_and_excludes_live():
    asyncio.run(_duration_scenario())


async def _duration_scenario():
    card = MediaCard(id='yt-M7lc1UVf-VE', media_type=MediaType.YOUTUBE, title='Example', subtitle='', image_url='', web_url='https://www.youtube.com/watch?v=M7lc1UVf-VE', badge='', action_label='')
    settings = Settings(youtube_api_key='test')
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(429))) as client:
        await enrich_youtube(client, settings, [card])
    assert card.duration_seconds is None
    for status in ['live', 'upcoming']:
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(200, json={'items': [{'id': 'M7lc1UVf-VE', 'snippet': {'liveBroadcastContent': status}, 'contentDetails': {'duration': 'PT3M'}}]}))) as client:
            await enrich_youtube(client, settings, [card])
        assert card.duration_seconds is None
        assert card.is_live == (status == 'live')

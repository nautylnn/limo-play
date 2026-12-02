import json

import httpx
from fastapi.testclient import TestClient

from app import feed, main, providers
from app.demo import spotify_demo
from app.settings import Settings


def test_zero_key_feed_delivers_30_news_3_category_youtube_and_yt_music_charts_plus_new_releases(monkeypatch):
    rss_vne = "".join(
        f"<item><title>VnExpress {i}</title><link>https://vnexpress.net/bai-{i}.html</link>"
        f"<pubDate>Tue, 02 Dec 2026 {i % 24:02d}:10:00 +0700</pubDate></item>"
        for i in range(12)
    )
    rss_tn = "".join(
        f"<item><title>Thanh Niên {i}</title><link>https://thanhnien.vn/tin-{i}.htm</link>"
        f"<pubDate>Tue, 02 Dec 2026 {i % 24:02d}:20:00 +0700</pubDate></item>"
        for i in range(12)
    )
    rss_tt = "".join(
        f'<item><title>Tuổi Trẻ {i}</title><link>https://tuoitre.vn/tt-{i}.htm</link>'
        f'<pubDate>Tue, 02 Dec 2026 {i % 24:02d}:30:00 +0700</pubDate>'
        f'<enclosure url="https://cdn.tuoitre.vn/thumb-{i}.jpg" type="image/jpeg" /></item>'
        for i in range(12)
    )
    atom_news = "".join(
        f'<entry><yt:videoId>Vid{i:08d}</yt:videoId><title>Thời sự {i}</title>'
        f'<link rel="alternate" href="https://www.youtube.com/watch?v=Vid{i:08d}"/>'
        f'<author><name>VTV24</name></author><published>2026-11-{10 + i:02d}T06:00:00+00:00</published></entry>'
        for i in range(6)
    )
    atom_esports = "".join(
        f'<entry><yt:videoId>Esp{i:08d}</yt:videoId><title>Esports Match {i}</title>'
        f'<link rel="alternate" href="https://www.youtube.com/watch?v=Esp{i:08d}"/>'
        f'<author><name>LoL Esports</name></author><published>2026-11-{10 + i:02d}T06:00:00+00:00</published></entry>'
        for i in range(6)
    )
    atom_sports = "".join(
        f'<entry><yt:videoId>Spt{i:08d}</yt:videoId><title>Sports Highlight {i}</title>'
        f'<link rel="alternate" href="https://www.youtube.com/watch?v=Spt{i:08d}"/>'
        f'<author><name>Kplus Sports</name></author><published>2026-11-{10 + i:02d}T06:00:00+00:00</published></entry>'
        for i in range(6)
    )
    ytm_browse_payload = {
        "contents": {
            "items": [
                {
                    "musicTwoRowItemRenderer": {
                        "title": {"runs": [{"text": f"New Song {i}"}]},
                        "subtitle": {"runs": [{"text": f"Artist {i}"}]},
                        "navigationEndpoint": {"watchEndpoint": {"videoId": f"Rel{i:08d}"}},
                        "thumbnailRenderer": {
                            "musicThumbnailRenderer": {
                                "thumbnail": {"thumbnails": [{"url": f"https://i.ytimg.com/vi/Rel{i:08d}/hqdefault.jpg"}]}
                            }
                        },
                    }
                }
                for i in range(10)
            ]
        }
    }
    ytm_playlist_payload = {
        "contents": {
            "twoColumnBrowseResultsRenderer": {
                "secondaryContents": {
                    "items": [
                        {
                            "musicResponsiveListItemRenderer": {
                                "flexColumns": [
                                    {"musicResponsiveListItemFlexColumnRenderer": {"text": {"runs": [{"text": f"Ranked Track {i}"}]}}},
                                    {"musicResponsiveListItemFlexColumnRenderer": {"text": {"runs": [{"text": f"Top Artist {i}"}]}}},
                                ],
                                "fixedColumns": [
                                    {"musicResponsiveListItemFixedColumnRenderer": {"text": {"runs": [{"text": f"3:{i % 60:02d}"}]}}}
                                ],
                                "playlistItemData": {"videoId": f"Plk{i:08d}"},
                            }
                        }
                        for i in range(1, 105)
                    ]
                }
            }
        }
    }
    long_article_body = " ".join(["tin"] * 250)

    def handler(request):
        host = request.url.host
        if host == "vnexpress.net":
            if request.url.path in ("", "/"):
                return httpx.Response(200, content='<h2><a href="https://vnexpress.net/top-vne-story.html">Tiêu điểm VnExpress hôm nay</a></h2>'.encode())
            if request.url.path.endswith(".rss"):
                return httpx.Response(200, content=f"<rss><channel>{rss_vne}</channel></rss>".encode())
            return httpx.Response(200, content=f"<article><p>{long_article_body}</p></article>".encode())
        if host == "thanhnien.vn":
            if request.url.path in ("", "/"):
                return httpx.Response(200, content='<h2><a href="/top-tn-story.htm">Tiêu điểm Thanh Niên hôm nay</a></h2>'.encode())
            if request.url.path.endswith(".rss"):
                return httpx.Response(200, content=f"<rss><channel>{rss_tn}</channel></rss>".encode())
            return httpx.Response(200, content=f"<article><p>{long_article_body}</p></article>".encode())
        if host == "tuoitre.vn":
            if request.url.path in ("", "/"):
                return httpx.Response(200, content='<h2><a href="/top-tt-story.htm">Tiêu điểm Tuổi Trẻ hôm nay</a></h2>'.encode())
            if request.url.path.endswith(".rss"):
                return httpx.Response(200, content=f"<rss><channel>{rss_tt}</channel></rss>".encode())
            return httpx.Response(200, content=f"<article><p>{long_article_body}</p></article>".encode())
        if host == "music.youtube.com" and request.url.path.startswith("/youtubei/v1/browse"):
            body = json.loads(request.content.decode() or "{}") if getattr(request, "content", None) else {}
            if str(body.get("browseId", "")).startswith("VLPL"):
                return httpx.Response(200, json=ytm_playlist_payload)
            return httpx.Response(200, json=ytm_browse_payload)
        if host == "www.youtube.com":
            if request.url.path == "/feeds/videos.xml":
                if request.url.params.get("playlist_id"):
                    return httpx.Response(
                        200,
                        content=(
                            '<feed xmlns="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">'
                            '<entry><media:group><media:thumbnail url="https://i1.ytimg.com/vi/abc12345678/hqdefault.jpg"/></media:group></entry></feed>'
                        ).encode(),
                    )
                cid = request.url.params.get("channel_id", "")
                if cid in ("UCvqRdlKsE5Q8mf8YXbdIJLw", "UCpnQwjzvDm1MOMtZV2zkVpA", "UCA1d3HFGFUmkKr2JIUA5Vlw"):
                    entries = atom_esports
                elif cid in ("UC9xeuekJd88ku9LDcmGdUOA", "UCbxWTKqVmD_AMeOIcKFhQ3Q", "UCbdlxg0t8O7WGPrFsVcz6Gg"):
                    entries = atom_sports
                else:
                    entries = atom_news
                return httpx.Response(
                    200,
                    content=(
                        '<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">'
                        f"{entries}</feed>"
                    ).encode(),
                )
            if request.url.path == "/watch":
                return httpx.Response(200, content=b'<html>"lengthSeconds":"215"</html>')
        return httpx.Response(404)

    real_client = httpx.AsyncClient

    def mock_client(**kwargs):
        return real_client(transport=httpx.MockTransport(handler), **kwargs)

    monkeypatch.setattr(feed.httpx, "AsyncClient", mock_client)
    settings = Settings(youtube_api_key=None, spotify_client_id=None, spotify_client_secret=None)
    monkeypatch.setattr(main, "feed_service", feed.FeedService(settings))

    with TestClient(main.app) as client:
        data = client.get("/api/v1/feed").json()

    assert data["refreshIntervalSeconds"] == 300
    by_type = {section["mediaType"]: section["items"] for section in data["sections"]}
    assert len(by_type["article"]) == 30
    assert by_type["article"][0]["badge"] == "TOP · VNEXPRESS"
    assert by_type["article"][1]["badge"] == "TOP · THANH NIÊN"
    assert by_type["article"][2]["badge"] == "TOP · TUỔI TRẺ"
    assert {item["subtitle"] for item in by_type["article"]} == {"VnExpress", "Thanh Niên", "Tuổi Trẻ"}
    assert all(item["durationSeconds"] >= 60 for item in by_type["article"])

    assert len(by_type["youtube"]) == 18
    assert {item["category"] for item in by_type["youtube"]} == {"news", "esports", "sports"}
    assert by_type["youtube"][0]["durationSeconds"] == 215

    assert [item["badge"] for item in by_type["spotify"][:2]] == ["TOP 100", "TOP 100"]
    assert by_type["spotify"][0]["title"] == "Daily Top 100 Global"
    assert by_type["spotify"][1]["title"] == "Daily Top 100 Vietnam"
    assert by_type["spotify"][2]["badge"] == "NEW RELEASE"
    assert by_type["spotify"][2]["durationSeconds"] == 215
    assert len(spotify_demo()) == 8
    assert providers.ATOM_NS.endswith("Atom}")

    with TestClient(main.app) as client:
        pl_res = client.get("/api/v1/music/playlist/PL4fGSI1pDJn6t3TXLGiiJdD-sZbrG3tG0")
        assert pl_res.status_code == 200
        pl_data = pl_res.json()
        assert len(pl_data["items"]) == 100
        assert pl_data["items"][0]["badge"] == "#1"
        assert pl_data["items"][99]["badge"] == "#100"
        assert pl_data["items"][0]["durationSeconds"] == 181
        assert client.get("/api/v1/music/playlist/PLunknown").status_code == 404

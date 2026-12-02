from .models import MediaCard, MediaType

MUSIC_IMAGE = "https://images.unsplash.com/photo-1511379938547-c1f69419868d?auto=format&fit=crop&w=900&q=80"
TRAVEL_IMAGE = "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80"
NEWS_IMAGE = "https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=900&q=80"


def youtube_demo() -> list[MediaCard]:
    return [
        MediaCard(
            id="yt-demo-1", media_type=MediaType.YOUTUBE, title="Khám phá Việt Nam",
            subtitle="VTV24", duration_seconds=165, image_url=TRAVEL_IMAGE,
            deep_link="vnd.youtube://watch?v=aqz-KE-bpKQ",
            web_url="https://www.youtube.com/watch?v=aqz-KE-bpKQ",
            badge="TIN TỨC", category="news", action_label="XEM VIDEO",
        ),
        MediaCard(
            id="yt-demo-2", media_type=MediaType.YOUTUBE, title="Khoảnh khắc Esports nổi bật",
            subtitle="LoL Esports", duration_seconds=138,
            image_url="https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg",
            deep_link="vnd.youtube://watch?v=jNQXAC9IVRw",
            web_url="https://www.youtube.com/watch?v=jNQXAC9IVRw",
            badge="ESPORTS", category="esports", action_label="XEM VIDEO",
        ),
        MediaCard(
            id="yt-demo-3", media_type=MediaType.YOUTUBE, title="Tổng hợp bóng đá cuối tuần",
            subtitle="Kplus Sports", duration_seconds=245,
            image_url=TRAVEL_IMAGE,
            deep_link="vnd.youtube://watch?v=aqz-KE-bpKQ",
            web_url="https://www.youtube.com/watch?v=aqz-KE-bpKQ",
            badge="THỂ THAO", category="sports", action_label="XEM VIDEO",
        ),
    ]


def spotify_demo() -> list[MediaCard]:
    """Fallback playlists and tracks for YouTube Music (keeps existing symbol name for API compatibility)."""
    playlists = [
        MediaCard(
            id="ytm-pl-daily-global",
            media_type=MediaType.SPOTIFY,
            title="Daily Top 100 Global",
            subtitle="YouTube Music Charts",
            image_url=MUSIC_IMAGE,
            deep_link="https://music.youtube.com/playlist?list=PL4fGSI1pDJn6t3TXLGiiJdD-sZbrG3tG0",
            web_url="https://music.youtube.com/playlist?list=PL4fGSI1pDJn6t3TXLGiiJdD-sZbrG3tG0",
            badge="TOP 100",
            category="playlist",
            action_label="NGHE NHẠC",
        ),
        MediaCard(
            id="ytm-pl-daily-vn",
            media_type=MediaType.SPOTIFY,
            title="Daily Top 100 Vietnam",
            subtitle="YouTube Music Charts",
            image_url=MUSIC_IMAGE,
            deep_link="https://music.youtube.com/playlist?list=PL4fGSI1pDJn57DkisEwlIpcs9FAt5yudJ",
            web_url="https://music.youtube.com/playlist?list=PL4fGSI1pDJn57DkisEwlIpcs9FAt5yudJ",
            badge="TOP 100",
            category="playlist",
            action_label="NGHE NHẠC",
        ),
    ]
    tracks = [
        ("ytm-demo-1", "Mang Tiền Về Cho Mẹ", "Đen ft. Nguyên Thảo", 392, "65_1_Q1bV0I"),
        ("ytm-demo-2", "Nấu Ăn Cho Em", "Đen ft. PiaLinh", 246, "ukHK1GVyr0I"),
        ("ytm-demo-3", "Đi Về Nhà", "Đen x JustaTee", 232, "vTJdVE_gjI0"),
        ("ytm-demo-4", "Trốn Tìm", "Đen ft. MTV band", 244, "Ws-QlpFklwE"),
        ("ytm-demo-5", "On & On", "Cartoon, Jéja, Daniel Levi", 208, "K4DyBUG242c"),
        ("ytm-demo-6", "Heroes Tonight", "Janji, Johnning", 208, "3nQNiWdeH2Q"),
    ]
    return playlists + [
        MediaCard(
            id=card_id,
            media_type=MediaType.SPOTIFY,
            title=title,
            subtitle=artist,
            duration_seconds=duration,
            image_url=f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
            deep_link=f"https://music.youtube.com/watch?v={vid}",
            web_url=f"https://music.youtube.com/watch?v={vid}",
            badge="NEW RELEASE",
            category="new_release",
            action_label="NGHE NHẠC",
        )
        for card_id, title, artist, duration, vid in tracks
    ]


def news_demo() -> list[MediaCard]:
    return [
        MediaCard(
            id="news-demo-1", media_type=MediaType.ARTICLE, title="Tin mới nhất trong ngày",
            subtitle="VnExpress", duration_seconds=180, image_url=NEWS_IMAGE,
            web_url="https://vnexpress.net/tin-tuc-24h",
            badge="TOP · VNEXPRESS", category="top", action_label="ĐỌC BÁO",
        ),
        MediaCard(
            id="news-demo-2", media_type=MediaType.ARTICLE, title="Tin tức nổi bật hôm nay",
            subtitle="Thanh Niên", duration_seconds=210, image_url=NEWS_IMAGE,
            web_url="https://thanhnien.vn",
            badge="TOP · THANH NIÊN", category="top", action_label="ĐỌC BÁO",
        ),
        MediaCard(
            id="news-demo-3", media_type=MediaType.ARTICLE, title="Tin nhanh và bình luận",
            subtitle="Tuổi Trẻ", duration_seconds=240, image_url=TRAVEL_IMAGE,
            web_url="https://tuoitre.vn",
            badge="TOP · TUỔI TRẺ", category="top", action_label="ĐỌC BÁO",
        ),
    ]

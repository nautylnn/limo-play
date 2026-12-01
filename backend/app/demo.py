from .models import MediaCard, MediaType

MUSIC_IMAGE = "https://images.unsplash.com/photo-1511379938547-c1f69419868d?auto=format&fit=crop&w=900&q=80"
TRAVEL_IMAGE = "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80"
NEWS_IMAGE = "https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=900&q=80"


def youtube_demo() -> list[MediaCard]:
    return [
        MediaCard(
            id="yt-demo-1", media_type=MediaType.YOUTUBE, title="Khám phá Việt Nam",
            subtitle="Video tuyển chọn cho hành trình", image_url=TRAVEL_IMAGE,
            deep_link="vnd.youtube://watch?v=aqz-KE-bpKQ",
            web_url="https://www.youtube.com/watch?v=aqz-KE-bpKQ",
            badge="YOUTUBE", action_label="XEM VIDEO",
        ),
        MediaCard(
            id="yt-demo-2", media_type=MediaType.YOUTUBE, title="Khoảnh khắc thư giãn",
            subtitle="Lựa chọn từ Limo Play",
            image_url="https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg",
            deep_link="vnd.youtube://watch?v=jNQXAC9IVRw",
            web_url="https://www.youtube.com/watch?v=jNQXAC9IVRw",
            badge="YOUTUBE", action_label="XEM VIDEO",
        ),
    ]


def spotify_demo() -> list[MediaCard]:
    return [
        MediaCard(
            id="sp-demo-1", media_type=MediaType.SPOTIFY, title="Today's Top Hits",
            subtitle="Spotify playlist", image_url=MUSIC_IMAGE,
            deep_link="spotify:playlist:37i9dQZF1DXcBWIGoYBM5M",
            web_url="https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M",
            badge="SPOTIFY", action_label="NGHE NHẠC",
        ),
        MediaCard(
            id="sp-demo-2", media_type=MediaType.SPOTIFY, title="Nhạc cho hành trình",
            subtitle="Limo Play selection",
            image_url="https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?auto=format&fit=crop&w=900&q=80",
            deep_link="spotify:track:11dFghVXANMlKmJXsNCbNl",
            web_url="https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl",
            badge="SPOTIFY", action_label="NGHE NHẠC",
        ),
    ]


def news_demo() -> list[MediaCard]:
    return [
        MediaCard(
            id="news-demo-1", media_type=MediaType.ARTICLE, title="Tin mới nhất trong ngày",
            subtitle="VNExpress", image_url=NEWS_IMAGE, web_url="https://vnexpress.net/tin-tuc-24h",
            badge="VNEXPRESS", action_label="ĐỌC BÁO",
        ),
        MediaCard(
            id="news-demo-2", media_type=MediaType.ARTICLE, title="Tin du lịch và điểm đến",
            subtitle="VNExpress Du lịch", image_url=TRAVEL_IMAGE, web_url="https://vnexpress.net/du-lich",
            badge="VNEXPRESS", action_label="ĐỌC BÁO",
        ),
    ]

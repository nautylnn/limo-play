import { FeedResponse } from './types';

const musicImage = 'https://images.unsplash.com/photo-1511379938547-c1f69419868d?auto=format&fit=crop&w=900&q=80';
const travelImage = 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80';
const newsImage = 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=900&q=80';

export const DEMO_FEED: FeedResponse = {
  generatedAt: new Date().toISOString(),
  demoMode: true,
  sections: [
    {
      id: 'youtube', mediaType: 'youtube', eyebrow: 'XEM NGAY', title: 'Video nổi bật',
      items: [
        { id: 'yt-demo-1', mediaType: 'youtube', title: 'Khám phá Việt Nam', subtitle: 'Video tuyển chọn cho hành trình', imageUrl: travelImage, deepLink: 'vnd.youtube://watch?v=aqz-KE-bpKQ', webUrl: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', badge: 'YOUTUBE', actionLabel: 'XEM VIDEO' },
        { id: 'yt-demo-2', mediaType: 'youtube', title: 'Khoảnh khắc thư giãn', subtitle: 'Lựa chọn từ Limo Play', imageUrl: 'https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg', deepLink: 'vnd.youtube://watch?v=jNQXAC9IVRw', webUrl: 'https://www.youtube.com/watch?v=jNQXAC9IVRw', badge: 'YOUTUBE', actionLabel: 'XEM VIDEO' },
      ],
    },
    {
      id: 'spotify', mediaType: 'spotify', eyebrow: 'NGHE NGAY', title: 'Âm nhạc cho chuyến đi',
      items: [
        { id: 'sp-demo-1', mediaType: 'spotify', title: 'Today’s Top Hits', subtitle: 'Spotify playlist', imageUrl: musicImage, deepLink: 'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M', webUrl: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M', badge: 'SPOTIFY', actionLabel: 'NGHE NHẠC' },
        { id: 'sp-demo-2', mediaType: 'spotify', title: 'Nhạc cho hành trình', subtitle: 'Limo Play selection', imageUrl: 'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?auto=format&fit=crop&w=900&q=80', deepLink: 'spotify:track:11dFghVXANMlKmJXsNCbNl', webUrl: 'https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl', badge: 'SPOTIFY', actionLabel: 'NGHE NHẠC' },
      ],
    },
    {
      id: 'vnexpress', mediaType: 'article', eyebrow: 'CẬP NHẬT', title: 'Tin mới từ VNExpress',
      items: [
        { id: 'news-demo-1', mediaType: 'article', title: 'Tin mới nhất trong ngày', subtitle: 'VNExpress', imageUrl: newsImage, webUrl: 'https://vnexpress.net/tin-tuc-24h', badge: 'VNEXPRESS', actionLabel: 'ĐỌC BÁO' },
        { id: 'news-demo-2', mediaType: 'article', title: 'Tin du lịch và điểm đến', subtitle: 'VNExpress Du lịch', imageUrl: travelImage, webUrl: 'https://vnexpress.net/du-lich', badge: 'VNEXPRESS', actionLabel: 'ĐỌC BÁO' },
      ],
    },
  ],
};

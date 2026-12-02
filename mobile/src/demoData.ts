import { FeedResponse } from './types';

const travelImage = 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80';
const newsImage = 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?auto=format&fit=crop&w=900&q=80';
const musicImage = 'https://images.unsplash.com/photo-1511379938547-c1f69419868d?auto=format&fit=crop&w=900&q=80';

export const DEMO_FEED: FeedResponse = {
  generatedAt: new Date().toISOString(),
  demoMode: true,
  refreshIntervalSeconds: 300,
  sections: [
    {
      id: 'youtube', mediaType: 'youtube', eyebrow: 'XEM NGAY', title: 'Video mới · Tin tức, Esports & Thể thao',
      items: [
        { id: 'yt-demo-1', mediaType: 'youtube', title: 'Khám phá Việt Nam', subtitle: 'VTV24', durationSeconds: 165, imageUrl: travelImage, deepLink: 'vnd.youtube://watch?v=aqz-KE-bpKQ', webUrl: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', badge: 'TIN TỨC', category: 'news', actionLabel: 'XEM VIDEO' },
        { id: 'yt-demo-2', mediaType: 'youtube', title: 'Khoảnh khắc Esports nổi bật', subtitle: 'LoL Esports', durationSeconds: 138, imageUrl: 'https://i.ytimg.com/vi/jNQXAC9IVRw/hqdefault.jpg', deepLink: 'vnd.youtube://watch?v=jNQXAC9IVRw', webUrl: 'https://www.youtube.com/watch?v=jNQXAC9IVRw', badge: 'ESPORTS', category: 'esports', actionLabel: 'XEM VIDEO' },
        { id: 'yt-demo-3', mediaType: 'youtube', title: 'Tổng hợp bóng đá cuối tuần', subtitle: 'Kplus Sports', durationSeconds: 245, imageUrl: travelImage, deepLink: 'vnd.youtube://watch?v=aqz-KE-bpKQ', webUrl: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', badge: 'THỂ THAO', category: 'sports', actionLabel: 'XEM VIDEO' },
      ],
    },
    {
      id: 'spotify', mediaType: 'spotify', eyebrow: 'NGHE NGAY', title: 'YouTube Music · Top 100 & Mới phát hành',
      items: [
        { id: 'ytm-pl-daily-global', mediaType: 'spotify', title: 'Daily Top 100 Global', subtitle: 'YouTube Music Charts', imageUrl: musicImage, deepLink: 'https://music.youtube.com/playlist?list=PL4fGSI1pDJn6t3TXLGiiJdD-sZbrG3tG0', webUrl: 'https://music.youtube.com/playlist?list=PL4fGSI1pDJn6t3TXLGiiJdD-sZbrG3tG0', badge: 'TOP 100', category: 'playlist', actionLabel: 'NGHE NHẠC' },
        { id: 'ytm-pl-daily-vn', mediaType: 'spotify', title: 'Daily Top 100 Vietnam', subtitle: 'YouTube Music Charts', imageUrl: musicImage, deepLink: 'https://music.youtube.com/playlist?list=PL4fGSI1pDJn57DkisEwlIpcs9FAt5yudJ', webUrl: 'https://music.youtube.com/playlist?list=PL4fGSI1pDJn57DkisEwlIpcs9FAt5yudJ', badge: 'TOP 100', category: 'playlist', actionLabel: 'NGHE NHẠC' },
        { id: 'ytm-demo-1', mediaType: 'spotify', title: 'Mang Tiền Về Cho Mẹ', subtitle: 'Đen ft. Nguyên Thảo', durationSeconds: 392, imageUrl: 'https://i.ytimg.com/vi/65_1_Q1bV0I/hqdefault.jpg', deepLink: 'https://music.youtube.com/watch?v=65_1_Q1bV0I', webUrl: 'https://music.youtube.com/watch?v=65_1_Q1bV0I', badge: 'NEW RELEASE', category: 'new_release', actionLabel: 'NGHE NHẠC' },
        { id: 'ytm-demo-2', mediaType: 'spotify', title: 'Nấu Ăn Cho Em', subtitle: 'Đen ft. PiaLinh', durationSeconds: 246, imageUrl: 'https://i.ytimg.com/vi/ukHK1GVyr0I/hqdefault.jpg', deepLink: 'https://music.youtube.com/watch?v=ukHK1GVyr0I', webUrl: 'https://music.youtube.com/watch?v=ukHK1GVyr0I', badge: 'NEW RELEASE', category: 'new_release', actionLabel: 'NGHE NHẠC' },
        { id: 'ytm-demo-3', mediaType: 'spotify', title: 'Đi Về Nhà', subtitle: 'Đen x JustaTee', durationSeconds: 232, imageUrl: 'https://i.ytimg.com/vi/vTJdVE_gjI0/hqdefault.jpg', deepLink: 'https://music.youtube.com/watch?v=vTJdVE_gjI0', webUrl: 'https://music.youtube.com/watch?v=vTJdVE_gjI0', badge: 'NEW RELEASE', category: 'new_release', actionLabel: 'NGHE NHẠC' },
        { id: 'ytm-demo-4', mediaType: 'spotify', title: 'Trốn Tìm', subtitle: 'Đen ft. MTV band', durationSeconds: 244, imageUrl: 'https://i.ytimg.com/vi/Ws-QlpFklwE/hqdefault.jpg', deepLink: 'https://music.youtube.com/watch?v=Ws-QlpFklwE', webUrl: 'https://music.youtube.com/watch?v=Ws-QlpFklwE', badge: 'NEW RELEASE', category: 'new_release', actionLabel: 'NGHE NHẠC' },
        { id: 'ytm-demo-5', mediaType: 'spotify', title: 'On & On', subtitle: 'Cartoon, Jéja, Daniel Levi', durationSeconds: 208, imageUrl: 'https://i.ytimg.com/vi/K4DyBUG242c/hqdefault.jpg', deepLink: 'https://music.youtube.com/watch?v=K4DyBUG242c', webUrl: 'https://music.youtube.com/watch?v=K4DyBUG242c', badge: 'NEW RELEASE', category: 'new_release', actionLabel: 'NGHE NHẠC' },
        { id: 'ytm-demo-6', mediaType: 'spotify', title: 'Heroes Tonight', subtitle: 'Janji, Johnning', durationSeconds: 208, imageUrl: 'https://i.ytimg.com/vi/3nQNiWdeH2Q/hqdefault.jpg', deepLink: 'https://music.youtube.com/watch?v=3nQNiWdeH2Q', webUrl: 'https://music.youtube.com/watch?v=3nQNiWdeH2Q', badge: 'NEW RELEASE', category: 'new_release', actionLabel: 'NGHE NHẠC' },
      ],
    },
    {
      id: 'vnexpress', mediaType: 'article', eyebrow: 'CẬP NHẬT', title: 'Tin nổi bật & Mới nhất · VnExpress, Thanh Niên, Tuổi Trẻ',
      items: [
        { id: 'news-demo-1', mediaType: 'article', title: 'Tin mới nhất trong ngày', subtitle: 'VnExpress', durationSeconds: 180, imageUrl: newsImage, webUrl: 'https://vnexpress.net/tin-tuc-24h', badge: 'TOP · VNEXPRESS', category: 'top', actionLabel: 'ĐỌC BÁO' },
        { id: 'news-demo-2', mediaType: 'article', title: 'Tin tức nổi bật hôm nay', subtitle: 'Thanh Niên', durationSeconds: 210, imageUrl: newsImage, webUrl: 'https://thanhnien.vn', badge: 'TOP · THANH NIÊN', category: 'top', actionLabel: 'ĐỌC BÁO' },
        { id: 'news-demo-3', mediaType: 'article', title: 'Tin nhanh và bình luận', subtitle: 'Tuổi Trẻ', durationSeconds: 240, imageUrl: travelImage, webUrl: 'https://tuoitre.vn', badge: 'TOP · TUỔI TRẺ', category: 'top', actionLabel: 'ĐỌC BÁO' },
      ],
    },
  ],
};

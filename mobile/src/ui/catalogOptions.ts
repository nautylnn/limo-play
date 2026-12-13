export interface CatalogCategory {
  id: string;
  labelVi: string;
  labelEn: string;
}

export interface CatalogOptions {
  videoCategories: CatalogCategory[];
  musicCategories: CatalogCategory[];
}

export const NEWS_CATEGORIES: CatalogCategory[] = [
  { id: 'vnexpress', labelVi: 'VnExpress', labelEn: 'VnExpress' },
  { id: 'thanhnien', labelVi: 'Thanh Niên', labelEn: 'Thanh Niên' },
  { id: 'tuoitre', labelVi: 'Tuổi Trẻ', labelEn: 'Tuổi Trẻ' },
];

export const DEFAULT_CATALOG: CatalogOptions = {
  videoCategories: [
    { id: 'news', labelVi: 'Tin tức', labelEn: 'News' },
    { id: 'esports', labelVi: 'Esports', labelEn: 'Esports' },
    { id: 'sports', labelVi: 'Thể thao', labelEn: 'Sports' },
  ],
  musicCategories: [
    { id: 'charts', labelVi: 'Bảng xếp hạng', labelEn: 'Charts' },
    { id: 'new_release', labelVi: 'Mới phát hành', labelEn: 'New releases' },
  ],
};

export const ALL_CATEGORY: CatalogCategory = { id: 'all', labelVi: 'Tất cả', labelEn: 'All' };

export function defaultCategory(choices: CatalogCategory[], saved?: string): string {
  return saved && choices.some(choice => choice.id === saved) ? saved : 'all';
}

export function musicCategory(categoryId?: string | null, category?: string | null, badge?: string): string {
  return categoryId ?? (category === 'playlist' || badge === 'TOP 100' ? 'charts' : 'new_release');
}

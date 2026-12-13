export type TrendCountryCode =
  | 'DE'
  | 'FR'
  | 'AE'
  | 'SA'
  | 'QA'
  | 'GB'
  | 'CH'
  | 'US'
  | 'IN'
  | 'SG'
  | 'AU'
  | 'NL'
  | 'IT';

export interface TrendCountryOptionDTO {
  code: TrendCountryCode;
  name: string;
  regionGroup: 'Europe' | 'Middle East' | 'Asia-Pacific' | 'Americas';
  flag: string;
}

export interface LiveGoogleTrendSignalDTO {
  countryCode: TrendCountryCode;
  countryName: string;
  geo: string;
  query: string;
}

export interface TrendBlogBriefSuggestionDTO {
  title: string;
  countryCode: TrendCountryCode;
  countryName: string;
  targetAudience: string;
  category: string;
  searchQueries: string[];
  buyerIntent: string;
  destinations: string;
  mustInclude: string;
  recommendedHeroImage: string;
}

export interface GoogleTrendsResearchResultDTO {
  countries: TrendCountryCode[];
  fetchedAt: string;
  signals: LiveGoogleTrendSignalDTO[];
  briefSuggestions: TrendBlogBriefSuggestionDTO[];
}

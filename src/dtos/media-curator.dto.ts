export type MediaCuratorSource =
  | 'unsplash'
  | 'facebook_page'
  | 'site_local'
  | 'pixabay'
  | 'wikimedia_commons'
  | 'pexels';

export interface MediaCuratorSourcesStatusDTO {
  unsplash: boolean;
  facebookPage: boolean;
  pixabay: boolean;
  siteLocalCount: number;
  wikimedia: boolean;
  pexels: boolean;
}

export interface CuratedPhotoCandidateDTO {
  sourceId: string;
  source: MediaCuratorSource;
  imageUrl: string;
  thumbnailUrl: string;
  width: number;
  height: number;
  photographer: string;
  photographerUrl?: string | null;
  sourcePageUrl?: string | null;
  downloadLocation?: string | null; // Unsplash mandatory download tracking endpoint
  suggestedTitle: string;
  suggestedTags: string;
  qualityScore: number; // 1-10
  qualityReason: string;
  isAiGenerated?: boolean;
  alreadyInLibrary: boolean;
}

export interface MediaCuratorSearchResultDTO {
  query: string;
  sourcesStatus: MediaCuratorSourcesStatusDTO;
  candidates: CuratedPhotoCandidateDTO[];
}

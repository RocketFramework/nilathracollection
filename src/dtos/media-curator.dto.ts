export type MediaCuratorSource = 'pexels' | 'pixabay' | 'wikimedia_commons';

export interface MediaCuratorSourcesStatusDTO {
  pexels: boolean;
  pixabay: boolean;
  wikimedia: boolean;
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

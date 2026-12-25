import { TrendCountryCode } from '@/dtos/google-trends.dto';

export type TravellerPromptSourceId =
  | 'conversational_search'
  | 'travel_communities'
  | 'nilathra_inquiries';

export interface TravellerPromptSignalDTO {
  source: TravellerPromptSourceId;
  sourceLabel: string;
  countryCode?: TrendCountryCode;
  countryName?: string;
  prompt: string;
  context?: string;
}

export interface TravellerPromptBriefSuggestionDTO {
  title: string;
  primaryPrompt: string;
  followUpPrompts: string[];
  sourceBreakdown: TravellerPromptSourceId[];
  targetAudience: string;
  category: string;
  aiCitationAngle: string;
  destinations: string;
  mustInclude: string;
  recommendedHeroImage: string;
}

export interface TravellerPromptsResearchResultDTO {
  countries: TrendCountryCode[];
  sources: TravellerPromptSourceId[];
  fetchedAt: string;
  sourceCounts: Record<TravellerPromptSourceId, number>;
  signals: TravellerPromptSignalDTO[];
  briefSuggestions: TravellerPromptBriefSuggestionDTO[];
}

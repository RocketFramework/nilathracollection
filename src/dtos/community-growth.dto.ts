export type CommunityPlatformType = 'fb_group' | 'fb_page';
export type CommunityMarketRegion = 'local' | 'international';
export type CommunityLinkRule = 'no_links' | 'links_in_comments' | 'promo_allowed';
export type CommunityJoinStatus = 'discovered' | 'requested' | 'joined' | 'paused' | 'dismissed';
export type CommunityPostStatus = 'draft' | 'pending_admin' | 'shared' | 'declined' | 'skipped';
export type CommunitySourceType = 'blog' | 'facebook' | 'custom';

export interface SocialCommunityTargetDTO {
  id: string;
  name: string;
  url: string;
  platform_type: CommunityPlatformType;
  market_region: CommunityMarketRegion;
  country_or_hub: string;
  audience_persona: string;
  link_rule: CommunityLinkRule;
  join_status: CommunityJoinStatus;
  member_count_est: string;
  discovery_reason: string;
  join_answer_suggestion: string;
  last_posted_at: string | null;
  posts_count: number;
  leads_generated: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface SaveSocialCommunityTargetDTO {
  id?: string;
  name: string;
  url: string;
  platform_type: CommunityPlatformType;
  market_region: CommunityMarketRegion;
  country_or_hub?: string;
  audience_persona: string;
  link_rule: CommunityLinkRule;
  join_status: CommunityJoinStatus;
  member_count_est?: string;
  discovery_reason?: string;
  join_answer_suggestion?: string;
  notes?: string;
}

export interface SocialCommunityPostDTO {
  id: string;
  target_id: string;
  target_name?: string;
  target_url?: string;
  target_platform_type?: CommunityPlatformType;
  target_market_region?: CommunityMarketRegion;
  target_link_rule?: CommunityLinkRule;
  target_audience_persona?: string;
  source_type: CommunitySourceType;
  source_title: string;
  source_url: string;
  source_image_url: string;
  main_post_text: string;
  first_comment_text: string;
  utm_url: string;
  call_to_action_type: string;
  status: CommunityPostStatus;
  shared_at: string | null;
  leads_count: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ScoutedCommunitySuggestionDTO {
  name: string;
  search_query: string;
  facebook_search_url: string;
  platform_type: CommunityPlatformType;
  market_region: CommunityMarketRegion;
  country_or_hub: string;
  audience_persona: string;
  recommended_link_rule: CommunityLinkRule;
  why_it_fits_nilathra: string;
  join_answer_suggestion: string;
  content_angle_tip: string;
}

export interface GenerateSharePackInputDTO {
  sourceType: CommunitySourceType;
  sourceTitle: string;
  sourceContent: string;
  sourceUrl?: string;
  sourceImageUrl?: string;
  targetIds: string[];
  extraAngle?: string;
}

export type YouTubeOutreachStatus = 'draft' | 'queued' | 'posted' | 'dismissed' | 'failed';

export interface YouTubeSearchVideoDTO {
  video_id: string;
  video_url: string;
  video_title: string;
  channel_title: string;
  channel_id: string;
  thumbnail_url: string;
  video_description: string;
  published_at: string | null;
  view_count: number;
  search_query: string;
}

export interface YouTubeOutreachCommentDTO {
  id: string;
  video_id: string;
  video_url: string;
  video_title: string;
  channel_title: string;
  channel_id: string;
  thumbnail_url: string;
  video_description: string;
  published_at: string | null;
  view_count: number;
  search_query: string;
  draft_comment: string;
  status: YouTubeOutreachStatus;
  posted_comment_id: string | null;
  posted_at: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}


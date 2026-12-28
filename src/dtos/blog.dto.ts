export interface AdminBlogPostDTO {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  author: string;
  image: string;
  status: string;
  reading_time: string;
  published_at: string | null;
  created_at: string | null;
  source_run_id: string | null;
}

export interface BlogLibraryImageDTO {
  id: string;
  image_url: string;
  title: string;
  theme_tags: string;
  used_count: number;
  last_used_at: string | null;
  pinterest_published_at?: string | null;
  pinterest_pin_url?: string | null;
  is_active: boolean;
  created_at: string;
}


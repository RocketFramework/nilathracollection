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

-- Track whether each Media Library image has already been published to Pinterest
-- so Aria never pins web images or double-pins the same Media Library image.

ALTER TABLE public.blog_image_library
  ADD COLUMN IF NOT EXISTS pinterest_published_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS pinterest_pin_url TEXT;

CREATE INDEX IF NOT EXISTS idx_blog_image_library_pinterest_unpinned
  ON public.blog_image_library (is_active, pinterest_published_at);

'use server';

import { revalidatePath } from 'next/cache';
import { BlogService } from '@/services/blog.service';

export async function listAdminBlogPostsAction() {
  try {
    const posts = await BlogService.listAdminBlogPosts();
    return { success: true, posts };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to load blog posts.', posts: [] };
  }
}

export async function deleteBlogPostAction(id: string) {
  try {
    const { slug } = await BlogService.deleteBlogPost(id);
    revalidatePath('/blog');
    revalidatePath(`/blog/${slug}`);
    revalidatePath('/admin/blogs');
    revalidatePath('/sitemap.xml');
    revalidatePath('/blog/feed.xml');
    revalidatePath('/llms-full.txt');
    return { success: true, slug };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to delete blog post.' };
  }
}

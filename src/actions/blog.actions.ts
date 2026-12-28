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

export async function listBlogLibraryImagesAction() {
  try {
    const images = await BlogService.listBlogLibraryImages();
    return { success: true, images };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to load blog media library.', images: [] };
  }
}

export async function uploadBlogLibraryImageAction(formData: FormData) {
  try {
    const file = formData.get('file') as File | null;
    const title = String(formData.get('title') || '');
    const themeTags = String(formData.get('themeTags') || '');
    if (!file) throw new Error('No image file selected.');
    const image = await BlogService.addBlogLibraryImage({ file, title, themeTags });
    revalidatePath('/admin/ai-workforce');
    return { success: true, image };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to upload image to media library.' };
  }
}

export async function updateBlogLibraryImageAction(id: string, title: string, themeTags: string) {
  try {
    const image = await BlogService.updateBlogLibraryImage(id, { title, themeTags });
    revalidatePath('/admin/ai-workforce');
    return { success: true, image };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to update image details.' };
  }
}

export async function deleteBlogLibraryImageAction(id: string) {
  try {
    await BlogService.deleteBlogLibraryImage(id);
    revalidatePath('/admin/ai-workforce');
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to delete image.' };
  }
}

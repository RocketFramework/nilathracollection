import { redirect } from 'next/navigation';
import { createClient } from '@/utils/supabase/server';
import { UserService } from '@/services/user.service';
import { BlogService } from '@/services/blog.service';
import AdminBlogsClient from './AdminBlogsClient';

export const dynamic = 'force-dynamic';

export default async function AdminBlogsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/admin/login');

  const roles = await UserService.resolveUserRoles(user.id);
  if (!roles.includes('admin')) redirect('/admin');

  let initialPosts: Awaited<ReturnType<typeof BlogService.listAdminBlogPosts>> = [];
  let initialError: string | null = null;

  try {
    initialPosts = await BlogService.listAdminBlogPosts();
  } catch (e: any) {
    initialError = e?.message || 'Failed to load blog posts.';
  }

  return <AdminBlogsClient initialPosts={initialPosts} initialError={initialError} />;
}

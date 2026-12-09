'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Newspaper,
  Trash2,
  ExternalLink,
  Search,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ImageOff,
  Calendar,
  Bot,
  X,
} from 'lucide-react';
import { AdminBlogPostDTO } from '@/dtos/blog.dto';
import { deleteBlogPostAction } from '@/actions/blog.actions';

interface Props {
  initialPosts: AdminBlogPostDTO[];
  initialError: string | null;
}

function formatDisplayDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function AdminBlogsClient({ initialPosts, initialError }: Props) {
  const [posts, setPosts] = useState<AdminBlogPostDTO[]>(initialPosts);
  const [search, setSearch] = useState('');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [confirmPost, setConfirmPost] = useState<AdminBlogPostDTO | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(initialError);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return posts;
    return posts.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.author.toLowerCase().includes(q)
    );
  }, [posts, search]);

  const handleConfirmDelete = async () => {
    if (!confirmPost) return;
    setDeletingId(confirmPost.id);
    setErrorBanner(null);
    setSuccessBanner(null);

    const res = await deleteBlogPostAction(confirmPost.id);
    setDeletingId(null);

    if (!res.success) {
      setErrorBanner(res.error || 'Failed to delete blog post.');
      return;
    }

    const deletedTitle = confirmPost.title;
    setPosts((prev) => prev.filter((p) => p.id !== confirmPost.id));
    setConfirmPost(null);
    setSuccessBanner(`Deleted "${deletedTitle}".`);
    setTimeout(() => setSuccessBanner(null), 4500);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Newspaper className="w-6 h-6 text-[#D4AF37]" />
            <h1 className="text-2xl font-bold font-playfair text-[#2B2B2B]">
              Blog Posts
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-neutral-200/80 text-neutral-700 text-xs font-semibold">
              {posts.length}
            </span>
          </div>
          <p className="text-sm text-[#6B7280] mt-1">
            Manage database-published blog articles. Deleting a post removes it from the public Journal immediately.
          </p>
        </div>

        <Link
          href="/admin/ai-workforce"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#2B2B2B] text-white text-sm font-medium hover:bg-black transition-colors self-start sm:self-auto"
        >
          <Bot className="w-4 h-4 text-[#D4AF37]" />
          Draft New in AI Workforce
        </Link>
      </div>

      {/* Banners */}
      {errorBanner && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {errorBanner}
          </span>
          <button onClick={() => setErrorBanner(null)} className="text-red-500 hover:text-red-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successBanner && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {successBanner}
          </span>
          <button onClick={() => setSuccessBanner(null)} className="text-emerald-600 hover:text-emerald-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 shadow-xs">
        <div className="relative">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, slug, category, or author..."
            className="w-full pl-10 pr-4 py-2 text-sm border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]"
          />
        </div>
      </div>

      {/* Posts List */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] shadow-xs overflow-hidden">
        {filteredPosts.length === 0 ? (
          <div className="p-12 text-center text-[#6B7280] text-sm">
            {posts.length === 0
              ? 'No database blog posts found.'
              : 'No blog posts match your search.'}
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {filteredPosts.map((post) => {
              const hasBrokenOrMissingImg = !post.image || brokenImages[post.id];
              return (
                <div
                  key={post.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4 hover:bg-[#FAF9F6] transition-colors"
                >
                  {/* Thumbnail */}
                  <div className="w-full sm:w-32 h-24 rounded-lg overflow-hidden bg-neutral-100 border border-[#E5E7EB] shrink-0 flex items-center justify-center relative">
                    {hasBrokenOrMissingImg ? (
                      <div className="flex flex-col items-center justify-center text-rose-500 text-[11px] font-medium gap-1 px-2 text-center">
                        <ImageOff className="w-5 h-5" />
                        <span>No image</span>
                      </div>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={post.image}
                        alt={post.title}
                        className="w-full h-full object-cover"
                        onError={() =>
                          setBrokenImages((prev) => ({ ...prev, [post.id]: true }))
                        }
                      />
                    )}
                  </div>

                  {/* Metadata */}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold uppercase tracking-wider">
                        {post.category}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase tracking-wider">
                        {post.status}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-[#6B7280]">
                        <Calendar className="w-3.5 h-3.5" />
                        {formatDisplayDate(post.published_at || post.created_at)}
                      </span>
                    </div>

                    <h2 className="text-base font-semibold text-[#2B2B2B] truncate">
                      {post.title}
                    </h2>

                    <p className="text-xs text-[#6B7280] font-mono truncate">
                      /blog/{post.slug}
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={`/blog/${post.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] text-xs font-medium text-[#374151] hover:bg-neutral-100 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      View
                    </a>
                    <button
                      type="button"
                      onClick={() => setConfirmPost(post)}
                      disabled={deletingId === post.id}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-medium hover:bg-rose-100 transition-colors disabled:opacity-50"
                    >
                      {deletingId === post.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {confirmPost && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-[#E5E7EB] space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-semibold text-[#2B2B2B]">
                  Delete Blog Post?
                </h3>
                <p className="text-sm text-[#6B7280]">
                  This will permanently remove{' '}
                  <span className="font-semibold text-[#2B2B2B]">
                    &ldquo;{confirmPost.title}&rdquo;
                  </span>{' '}
                  from the website. This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmPost(null)}
                disabled={Boolean(deletingId)}
                className="px-4 py-2 rounded-lg border border-[#E5E7EB] text-sm font-medium text-[#374151] hover:bg-neutral-50 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={Boolean(deletingId)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-medium hover:bg-rose-700 transition-colors disabled:opacity-50"
              >
                {deletingId && <Loader2 className="w-4 h-4 animate-spin" />}
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

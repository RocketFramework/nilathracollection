'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  RefreshCw,
  Loader2,
  Sparkles,
  Send,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Globe,
} from 'lucide-react';
import { FacebookPagePostDTO } from '@/services/facebook-page.service';
import { AiAgentRunDTO } from '@/dtos/ai-workforce.dto';
import {
  listFacebookPagePostsAction,
  createBlogFromFacebookPostAction,
} from '@/actions/ai-workforce.actions';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onRunCreated: (run: AiAgentRunDTO, publishedSlug?: string | null, syndicated?: boolean) => void;
}

export default function FacebookPostPickerModal({ isOpen, onClose, onRunCreated }: Props) {
  const [posts, setPosts] = useState<FacebookPagePostDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [processingPostId, setProcessingPostId] = useState<string | null>(null);
  const [processingMode, setProcessingMode] = useState<'draft' | 'publish' | null>(null);

  const loadPosts = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listFacebookPagePostsAction();
      if (!res.success) {
        setError(res.error || 'Failed to load Facebook Page posts.');
        setPosts([]);
      } else {
        setPosts(res.posts || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadPosts();
    }
  }, [isOpen]);

  const handleConvert = async (post: FacebookPagePostDTO, autoPublish: boolean) => {
    if (
      autoPublish &&
      !window.confirm(
        'Convert this Facebook post into a full Nilathra Journal article, publish it live, and syndicate to Pinterest / Social?'
      )
    ) {
      return;
    }

    setProcessingPostId(post.id);
    setProcessingMode(autoPublish ? 'publish' : 'draft');
    setError(null);
    try {
      const res = await createBlogFromFacebookPostAction({
        postId: post.id,
        message: post.message,
        imageUrl: post.imageUrl,
        permalink: post.permalinkUrl,
        autoPublish,
      });

      if (!res.success) {
        setError(res.error || 'Failed to convert Facebook post.');
        return;
      }

      if (res.skippedDuplicate) {
        setError(
          `This Facebook post was already converted${res.publishedSlug ? ` (/blog/${res.publishedSlug})` : ''}.`
        );
        return;
      }

      if (res.run) {
        onRunCreated(res.run, res.publishedSlug, res.syndicated);
        onClose();
      }
    } finally {
      setProcessingPostId(null);
      setProcessingMode(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl border border-[#E5E0D8] shadow-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-[#0F2421] text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center text-[#E8C868]">
              <Globe size={18} />
            </div>
            <div>
              <h3 className="text-base font-serif font-bold">
                Import from Nilathra Collection Facebook Page
              </h3>
              <p className="text-[11px] text-white/70">
                Choose the exact Facebook post you want Aria to turn into a luxury Nilathra Journal article &amp; syndicate to Pinterest / Blogger / WordPress.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadPosts}
              disabled={loading}
              className="p-2 rounded-xl text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Refresh Facebook Page Posts"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 bg-[#FAF8F4] space-y-4">
          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-start gap-2.5">
              <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-600" />
              <div className="space-y-1">
                <p className="font-semibold">{error}</p>
                {error.includes('FACEBOOK_PAGE_ID') && (
                  <p className="text-[11px] text-rose-700">
                    Add <span className="font-mono font-bold">FACEBOOK_PAGE_ID</span> and{' '}
                    <span className="font-mono font-bold">FACEBOOK_PAGE_ACCESS_TOKEN</span> in your{' '}
                    <span className="font-mono">.env.local</span> and Vercel Environment Variables, then click Refresh.
                  </p>
                )}
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-neutral-500">
              <Loader2 size={24} className="animate-spin text-emerald-800" />
              <span className="text-xs font-semibold">Fetching recent posts from your Nilathra Facebook Page...</span>
            </div>
          ) : posts.length === 0 && !error ? (
            <div className="py-14 text-center text-xs text-neutral-500">
              No recent posts with text or photos found on your Facebook Page.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {posts.map((post) => {
                const isBusy = processingPostId === post.id;
                const alreadyDone = Boolean(post.alreadyConvertedSlug);
                return (
                  <div
                    key={post.id}
                    className="rounded-2xl border border-[#E5E0D8] bg-white overflow-hidden shadow-2xs flex flex-col justify-between"
                  >
                    <div>
                      {post.imageUrl ? (
                        <div className="relative h-44 bg-neutral-100 overflow-hidden">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={post.imageUrl}
                            alt="Facebook post"
                            className="w-full h-full object-cover"
                          />
                          {alreadyDone && (
                            <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-700 text-white text-[10px] font-bold shadow">
                              <CheckCircle2 size={11} /> Converted
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="px-4 pt-3 flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                            Text-Only Post
                          </span>
                          {alreadyDone && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                              <CheckCircle2 size={11} /> Converted
                            </span>
                          )}
                        </div>
                      )}

                      <div className="p-4 space-y-2">
                        <div className="flex items-center justify-between text-[10px] text-neutral-400">
                          <span>
                            {new Date(post.createdTime).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </span>
                          {post.permalinkUrl && (
                            <a
                              href={post.permalinkUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-800 hover:underline font-semibold"
                            >
                              View on FB <ExternalLink size={10} />
                            </a>
                          )}
                        </div>
                        <p className="text-xs text-neutral-700 leading-relaxed line-clamp-4 whitespace-pre-wrap">
                          {post.message || '(Photo post without caption)'}
                        </p>
                      </div>
                    </div>

                    <div className="px-4 py-3 bg-neutral-50 border-t border-neutral-100 flex items-center gap-2">
                      {alreadyDone ? (
                        <a
                          href={`/blog/${post.alreadyConvertedSlug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full text-center inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
                        >
                          View Published Blog <ExternalLink size={12} />
                        </a>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={Boolean(processingPostId)}
                            onClick={() => handleConvert(post, false)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-bold disabled:opacity-50 cursor-pointer"
                          >
                            {isBusy && processingMode === 'draft' ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Sparkles size={13} className="text-amber-600" />
                            )}
                            {isBusy && processingMode === 'draft' ? 'Drafting...' : 'Draft with Aria'}
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(processingPostId)}
                            onClick={() => handleConvert(post, true)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#0F2421] hover:bg-[#173631] text-[#E8C868] text-xs font-bold disabled:opacity-50 cursor-pointer"
                          >
                            {isBusy && processingMode === 'publish' ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Send size={13} />
                            )}
                            {isBusy && processingMode === 'publish' ? 'Publishing...' : 'Publish & Syndicate'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

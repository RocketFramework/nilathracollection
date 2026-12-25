'use client';

import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';

/**
 * Extracts a YouTube 11-char video ID from watch, youtu.be, shorts, or embed URLs.
 */
export function extractYouTubeVideoId(rawUrl: string): string | null {
  const url = String(rawUrl || '').trim();
  if (!url) return null;
  const patterns = [
    /(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/watch\?(?:[^#\s]*&)?v=([a-zA-Z0-9_-]{11})/i,
    /(?:https?:\/\/)?(?:www\.)?youtu\.be\/([a-zA-Z0-9_-]{11})/i,
    /(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/i,
    /(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/i,
  ];
  for (const re of patterns) {
    const m = url.match(re);
    if (m?.[1]) return m[1];
  }
  return null;
}

function getStandaloneYouTubeFromParagraph(
  children: React.ReactNode
): { videoId: string; caption?: string } | null {
  const arr = React.Children.toArray(children).filter((child) => {
    if (typeof child === 'string') return child.trim().length > 0;
    return true;
  });

  if (arr.length !== 1) return null;
  const only = arr[0];

  // Case 1: bare YouTube URL text on its own line
  if (typeof only === 'string') {
    const trimmed = only.trim();
    if (/^https?:\/\/\S+$/i.test(trimmed)) {
      const id = extractYouTubeVideoId(trimmed);
      if (id) return { videoId: id };
    }
    return null;
  }

  // Case 2: Markdown link `[Optional Caption](https://youtube.com/...)` or autolinked <a> on its own line
  if (React.isValidElement(only)) {
    const props = (only.props || {}) as { href?: string; children?: React.ReactNode };
    if (typeof props.href === 'string') {
      const id = extractYouTubeVideoId(props.href);
      if (id) {
        const text =
          typeof props.children === 'string'
            ? props.children.trim()
            : Array.isArray(props.children)
              ? props.children.filter((c) => typeof c === 'string').join('').trim()
              : '';
        const isUrlLabel = !text || /^https?:\/\//i.test(text);
        return { videoId: id, caption: isUrlLabel ? undefined : text };
      }
    }
  }

  return null;
}

interface Props {
  content: string;
}

export default function BlogMarkdownContent({ content }: Props) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeRaw]}
      components={{
        p({ children }) {
          const yt = getStandaloneYouTubeFromParagraph(children);
          if (yt) {
            return (
              <figure className="my-10 not-prose">
                <div className="relative w-full aspect-video rounded-2xl overflow-hidden shadow-lg border border-neutral-200 bg-black">
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${yt.videoId}?rel=0`}
                    title={yt.caption || 'YouTube Video'}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    loading="lazy"
                    className="absolute inset-0 w-full h-full border-0"
                  />
                </div>
                {yt.caption && (
                  <figcaption className="mt-3 text-center text-xs text-neutral-500 italic">
                    {yt.caption}
                  </figcaption>
                )}
              </figure>
            );
          }

          // If a paragraph wraps only a single <img>, avoid nesting <figure> inside <p>
          const nonEmpty = React.Children.toArray(children).filter(
            (c) => !(typeof c === 'string' && c.trim() === '')
          );
          if (
            nonEmpty.length === 1 &&
            React.isValidElement(nonEmpty[0]) &&
            (nonEmpty[0].type === 'img' ||
              (nonEmpty[0].props as any)?.node?.tagName === 'img')
          ) {
            return <>{children}</>;
          }

          return <p>{children}</p>;
        },
        img({ src, alt }) {
          const imgSrc = typeof src === 'string' ? src : '';
          if (!imgSrc) return null;
          const caption = (alt || '').trim();
          return (
            <figure className="my-10 not-prose">
              <div className="overflow-hidden rounded-2xl border border-neutral-100 shadow-md bg-neutral-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imgSrc}
                  alt={caption || 'Nilathra Collection Sri Lanka'}
                  loading="lazy"
                  className="w-full h-auto max-h-[560px] object-cover block"
                />
              </div>
              {caption && (
                <figcaption className="mt-3 text-center text-xs text-neutral-500 italic">
                  {caption}
                </figcaption>
              )}
            </figure>
          );
        },
      }}
    >
      {content}
    </ReactMarkdown>
  );
}

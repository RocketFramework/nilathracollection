'use client';

import React from 'react';
import { ExternalLink, FileText, Image as ImageIcon } from 'lucide-react';

interface ParsedWhatsAppMedia {
  cleanText: string;
  images: string[];
  files: { url: string; label: string }[];
}

export function parseWhatsAppMediaMarkers(raw?: string | null): ParsedWhatsAppMedia {
  const input = String(raw || '');
  const images: string[] = [];
  const files: { url: string; label: string }[] = [];

  const imgRegex = /\[MEDIA_IMAGE:(https?:\/\/[^\]]+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = imgRegex.exec(input)) !== null) {
    images.push(match[1].trim());
  }

  const fileRegex = /\[MEDIA_FILE:(https?:\/\/[^|\]]+)(?:\|([^\]]*))?\]/g;
  while ((match = fileRegex.exec(input)) !== null) {
    files.push({
      url: match[1].trim(),
      label: (match[2] || 'Attachment').trim(),
    });
  }

  const cleanText = input
    .replace(/\n?\[MEDIA_IMAGE:https?:\/\/[^\]]+\]/g, '')
    .replace(/\n?\[MEDIA_FILE:https?:\/\/[^\]]+\]/g, '')
    .trim();

  return { cleanText, images, files };
}

export default function WhatsAppMessageBody({
  text,
  fallbackText = '(Empty message body)',
  textClassName = 'whitespace-pre-wrap text-xs sm:text-[13px] leading-relaxed',
}: {
  text?: string | null;
  fallbackText?: string;
  textClassName?: string;
}) {
  const { cleanText, images, files } = parseWhatsAppMediaMarkers(text);
  const hideGenericPlaceholder =
    (images.length > 0 || files.length > 0) &&
    /^\[Sent a (?:image|sticker|document|video|audio) attachment\]$/i.test(cleanText);

  return (
    <div className="space-y-2">
      {images.length > 0 && (
        <div className="space-y-2">
          {images.map((url, idx) => (
            <a
              key={`${url}-${idx}`}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="group relative block overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100 max-w-sm"
              title="Click to open full-size image in a new tab"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt="WhatsApp image attachment"
                className="w-full max-h-72 object-contain bg-white"
              />
              <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/70 text-white text-[10px] font-semibold opacity-0 group-hover:opacity-100 transition-opacity">
                <ImageIcon size={11} />
                Open full size
                <ExternalLink size={10} />
              </span>
            </a>
          ))}
        </div>
      )}

      {files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {files.map((f, idx) => (
            <a
              key={`${f.url}-${idx}`}
              href={f.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold transition-colors"
            >
              <FileText size={13} className="text-emerald-700" />
              <span className="truncate max-w-[220px]">{f.label}</span>
              <ExternalLink size={11} className="text-emerald-700 shrink-0" />
            </a>
          ))}
        </div>
      )}

      {!hideGenericPlaceholder && (cleanText || (images.length === 0 && files.length === 0)) && (
        <p className={textClassName}>{cleanText || fallbackText}</p>
      )}
    </div>
  );
}

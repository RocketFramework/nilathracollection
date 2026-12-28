'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Image as ImageIcon,
  Upload,
  Trash2,
  X,
  Loader2,
  CheckCircle2,
  Sparkles,
  Pencil,
  Check,
} from 'lucide-react';
import { BlogLibraryImageDTO } from '@/dtos/blog.dto';
import {
  listBlogLibraryImagesAction,
  uploadBlogLibraryImageAction,
  updateBlogLibraryImageAction,
  deleteBlogLibraryImageAction,
} from '@/actions/blog.actions';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSelectForBrief?: (imageUrl: string, title: string) => void;
  onInsertInline?: (imageUrl: string, title: string) => void;
}

export default function BlogMediaLibraryModal({
  isOpen,
  onClose,
  onSelectForBrief,
  onInsertInline,
}: Props) {
  const [images, setImages] = useState<BlogLibraryImageDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editTags, setEditTags] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [titleInput, setTitleInput] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadImages = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listBlogLibraryImagesAction();
      if (!res.success) {
        setError(res.error || 'Failed to load media library.');
      } else {
        setImages(res.images);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      loadImages();
    }
  }, [isOpen, loadImages]);

  if (!isOpen) return null;

  // Convert AVIF / WebP (including 10-bit/HDR AVIF bitstreams that server-side libheif rejects)
  // into a clean, web- & social-ready JPEG in the browser before uploading.
  const normalizeImageForUpload = async (file: File): Promise<File> => {
    const lowerName = (file.name || '').toLowerCase();
    const isAvifOrWebp =
      file.type === 'image/avif' ||
      file.type === 'image/webp' ||
      lowerName.endsWith('.avif') ||
      lowerName.endsWith('.webp');
    if (!isAvifOrWebp) return file;

    try {
      const bitmap = await createImageBitmap(file);
      const maxWidth = 1600;
      const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
      const targetW = Math.max(1, Math.round(bitmap.width * scale));
      const targetH = Math.max(1, Math.round(bitmap.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmap.close();
        return file;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);
      bitmap.close();

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.92)
      );
      if (!blob) return file;

      const jpgName = file.name.replace(/\.(avif|webp)$/i, '.jpg');
      return new File([blob], jpgName.endsWith('.jpg') ? jpgName : `${jpgName}.jpg`, {
        type: 'image/jpeg',
      });
    } catch {
      return file;
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setUploading(true);
    setError(null);
    setNotice(null);
    let uploadedCount = 0;

    try {
      let lastUploaded: BlogLibraryImageDTO | null = null;
      for (const rawFile of files) {
        const file = await normalizeImageForUpload(rawFile);
        const fd = new FormData();
        fd.append('file', file);
        const derivedTitle =
          files.length === 1 && titleInput.trim()
            ? titleInput.trim()
            : rawFile.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
        fd.append('title', derivedTitle);
        fd.append('themeTags', tagsInput.trim());

        const res = await uploadBlogLibraryImageAction(fd);
        if (!res.success || !res.image) {
          setError(res.error || `Failed to upload ${rawFile.name}`);
        } else {
          setImages((prev) => [res.image!, ...prev]);
          lastUploaded = res.image;
          uploadedCount++;
        }
      }

      if (uploadedCount > 0) {
        const hadManualInputs = Boolean(titleInput.trim() || tagsInput.trim());
        setTitleInput('');
        setTagsInput('');
        if (uploadedCount === 1 && lastUploaded && !hadManualInputs) {
          setEditingId(lastUploaded.id);
          setEditTitle(lastUploaded.title);
          setEditTags(lastUploaded.theme_tags || '');
          setNotice('Photo uploaded! You can edit its title and tags right on the card below.');
        } else {
          setNotice(`Uploaded ${uploadedCount} photo${uploadedCount > 1 ? 's' : ''} — click the edit icon on any photo to update its title & tags anytime.`);
        }
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const startEditing = (img: BlogLibraryImageDTO) => {
    setEditingId(img.id);
    setEditTitle(img.title || '');
    setEditTags(img.theme_tags || '');
    setError(null);
  };

  const handleSaveEdit = async (id: string) => {
    if (!editTitle.trim()) {
      setError('Photo title cannot be empty.');
      return;
    }
    setSavingEdit(true);
    setError(null);
    try {
      const res = await updateBlogLibraryImageAction(id, editTitle.trim(), editTags.trim());
      if (!res.success || !res.image) {
        setError(res.error || 'Failed to update photo details.');
        return;
      }
      setImages((prev) => prev.map((item) => (item.id === id ? res.image! : item)));
      setEditingId(null);
      setNotice(`Updated "${res.image.title}".`);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setError(null);
    try {
      const res = await deleteBlogLibraryImageAction(id);
      if (!res.success) {
        setError(res.error || 'Failed to delete image.');
        return;
      }
      setImages((prev) => prev.filter((img) => img.id !== id));
    } finally {
      setDeletingId(null);
    }
  };

  const unusedCount = images.filter((i) => i.used_count === 0).length;

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-[#E5E7EB] overflow-hidden">
        {/* Header */}
        <div className="bg-[#0F2421] text-white px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center">
              <ImageIcon size={18} className="text-[#E8C868]" />
            </div>
            <div>
              <h3 className="text-base font-bold font-playfair tracking-wide">
                Aria&apos;s Blog Media Library ({images.length} photos · {unusedCount} unused)
              </h3>
              <p className="text-xs text-white/70">
                Upload bespoke Sri Lanka photos here. Aria&apos;s Auto-Pilot automatically picks an <strong>unused</strong> matching photo for every auto-published blog (and Pinterest/Blogger post).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10"
          >
            <X size={18} />
          </button>
        </div>

        {/* Upload Bar */}
        <div className="px-6 py-4 bg-[#FAF8F4] border-b border-[#E5E0D8] space-y-3 shrink-0">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
            <input
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="Photo title / scene (optional — defaults to filename)"
              className="md:col-span-5 px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
            />
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Tags / region (e.g. hatton, tea trails, honeymoon, yala, dubai)"
              className="md:col-span-4 px-3 py-2 rounded-xl border border-neutral-200 text-xs bg-white"
            />
            <label className="md:col-span-3 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F2421] hover:bg-black text-[#E8C868] text-xs font-bold cursor-pointer shadow-xs">
              {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              <span>{uploading ? 'Uploading...' : 'Upload Photo(s)'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif,.jpg,.jpeg,.png,.webp,.avif,image/*"
                multiple
                disabled={uploading}
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>
          <p className="text-[11px] text-neutral-500">
            Supports <strong>JPG, PNG, WebP, and AVIF</strong> (up to 10 MB each — auto-optimized for blog, Pinterest, LinkedIn &amp; Blogger).
          </p>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 size={14} className="text-emerald-700 shrink-0" />
              {notice}
            </div>
          )}

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-neutral-500">
              <Loader2 size={18} className="animate-spin text-emerald-700" />
              Loading uploaded photos...
            </div>
          ) : images.length === 0 ? (
            <div className="py-12 text-center space-y-2 text-neutral-500">
              <ImageIcon size={36} className="mx-auto text-neutral-300" />
              <p className="text-sm font-semibold text-neutral-700">No photos uploaded to Aria&apos;s Media Library yet</p>
              <p className="text-xs max-w-md mx-auto">
                Upload 5–20 high-res Sri Lanka luxury photos above (you can select multiple files at once). Aria will automatically pick fresh unused photos for every auto-published blog.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {images.map((img) => (
                <div
                  key={img.id}
                  className="rounded-2xl border border-neutral-200 bg-white overflow-hidden flex flex-col shadow-2xs"
                >
                  <div className="relative h-36 bg-neutral-100 overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.image_url}
                      alt={img.title}
                      className="w-full h-full object-cover"
                    />
                    <span
                      className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold shadow-xs ${
                        img.used_count === 0
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white/90 text-neutral-700 border border-neutral-200'
                      }`}
                    >
                      {img.used_count === 0 ? 'Unused (Priority)' : `Used ${img.used_count}x`}
                    </span>
                  </div>

                  <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                    {editingId === img.id ? (
                      <div className="space-y-2">
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-0.5">
                            Title
                          </label>
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 text-xs bg-white focus:outline-none focus:border-[#0F2421]"
                            placeholder="Photo title / scene"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-0.5">
                            Tags
                          </label>
                          <input
                            type="text"
                            value={editTags}
                            onChange={(e) => setEditTags(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 text-xs bg-white focus:outline-none focus:border-[#0F2421]"
                            placeholder="e.g. yala, leopard, safari, luxury"
                          />
                        </div>
                        <div className="flex items-center justify-end gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            disabled={savingEdit}
                            className="px-2.5 py-1 rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-50 text-[10px] font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEdit(img.id)}
                            disabled={savingEdit}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0F2421] hover:bg-black text-[#E8C868] text-[10px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {savingEdit ? <Loader2 size={10} className="animate-spin" /> : <Check size={10} />}
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="text-xs font-bold text-neutral-900 truncate" title={img.title}>
                          {img.title}
                        </div>
                        <div className="text-[10px] text-neutral-500 truncate mt-0.5">
                          {img.theme_tags ? `Tags: ${img.theme_tags}` : 'No tags yet — click edit to add'}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-neutral-100">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {onSelectForBrief && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectForBrief(img.image_url, img.title);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold cursor-pointer"
                            title="Set as article cover / hero image"
                          >
                            <Sparkles size={10} /> Set Cover
                          </button>
                        )}
                        {onInsertInline && (
                          <button
                            type="button"
                            onClick={() => {
                              onInsertInline(img.image_url, img.title);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold cursor-pointer"
                            title="Insert this photo inside the article body"
                          >
                            <ImageIcon size={10} /> Insert in Body
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditing(img)}
                          className="p-1.5 rounded-lg text-neutral-400 hover:text-[#0F2421] hover:bg-neutral-100 cursor-pointer"
                          title="Edit title & tags"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === img.id}
                          onClick={() => handleDelete(img.id)}
                          className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                          title="Delete from media library"
                        >
                          {deletingId === img.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

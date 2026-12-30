'use client';

import React, { useEffect, useState } from 'react';
import {
  Search,
  Sparkles,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Image as ImageIcon,
  ExternalLink,
  Camera,
} from 'lucide-react';
import {
  CuratedPhotoCandidateDTO,
  MediaCuratorSource,
  MediaCuratorSourcesStatusDTO,
} from '@/dtos/media-curator.dto';
import {
  getMediaCuratorStatusAction,
  searchCuratedPhotosAction,
  importCuratedPhotoAction,
} from '@/actions/media-curator.actions';

const PRESET_THEMES = [
  'Yala Leopard Safari',
  'Sigiriya Rock Sunrise',
  'Ella Nine Arch Bridge',
  'Ceylon Tea Estates',
  'Galle Fort Coast',
  'Mirissa Whale Watching',
  'Kandy Temple Culture',
  'Sri Lanka Luxury Villa',
];

interface MediaCuratorStudioPanelProps {
  libraryCount: number;
  onOpenMediaLibrary: () => void;
  onImportedToLibrary: () => void;
  onNotifySuccess: (msg: string) => void;
  onNotifyError: (msg: string) => void;
}

export default function MediaCuratorStudioPanel({
  libraryCount,
  onOpenMediaLibrary,
  onImportedToLibrary,
  onNotifySuccess,
  onNotifyError,
}: MediaCuratorStudioPanelProps) {
  const [sourcesStatus, setSourcesStatus] = useState<MediaCuratorSourcesStatusDTO>({
    unsplash: false,
    facebookPage: false,
    pixabay: false,
    siteLocalCount: 0,
    wikimedia: true,
    pexels: false,
  });
  const [query, setQuery] = useState('');
  const [selectedSources, setSelectedSources] = useState<MediaCuratorSource[]>([
    'unsplash',
    'facebook_page',
    'site_local',
    'pixabay',
    'wikimedia_commons',
  ]);
  const [realPhotosOnly, setRealPhotosOnly] = useState(true);
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [candidates, setCandidates] = useState<CuratedPhotoCandidateDTO[]>([]);
  const [edits, setEdits] = useState<Record<string, { title: string; tags: string }>>({});
  const [importingId, setImportingId] = useState<string | null>(null);
  const [importedIds, setImportedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    getMediaCuratorStatusAction().then((res) => {
      if (res.success) setSourcesStatus(res.sourcesStatus);
    });
  }, []);

  const toggleSource = (src: MediaCuratorSource) => {
    setSelectedSources((prev) =>
      prev.includes(src) ? prev.filter((s) => s !== src) : [...prev, src]
    );
  };

  const runSearch = async (searchText?: string, nextPage = 1, append = false) => {
    const q = (searchText ?? query).trim();
    if (!q) {
      onNotifyError('Enter a Sri Lanka destination or travel theme to scout photos.');
      return;
    }
    if (selectedSources.length === 0) {
      onNotifyError('Select at least one photo source.');
      return;
    }
    setQuery(q);
    if (append) {
      setLoadingMore(true);
    } else {
      setSearching(true);
    }
    try {
      const res = await searchCuratedPhotosAction({
        query: q,
        sources: selectedSources,
        limitPerSource: 15,
        realPhotosOnly,
        page: nextPage,
      });
      if (!res.success || !res.result) {
        onNotifyError(res.error || 'Could not search free travel photos.');
        return;
      }
      setSourcesStatus(res.result.sourcesStatus);
      setPage(nextPage);

      const newItems = res.result.candidates;
      setCandidates((prev) => {
        if (!append) return newItems;
        const existingIds = new Set(prev.map((p) => p.sourceId));
        return [...prev, ...newItems.filter((n) => !existingIds.has(n.sourceId))];
      });

      setEdits((prev) => {
        const next = append ? { ...prev } : {};
        for (const c of newItems) {
          if (!next[c.sourceId]) {
            next[c.sourceId] = { title: c.suggestedTitle, tags: c.suggestedTags };
          }
        }
        return next;
      });
      setImportedIds((prev) => {
        const next = append ? new Set(prev) : new Set<string>();
        for (const c of newItems) {
          if (c.alreadyInLibrary) next.add(c.sourceId);
        }
        return next;
      });

      if (!append && newItems.length === 0) {
        onNotifyError(`No landscape high-res photos found for "${q}". Try a broader Sri Lanka keyword.`);
      } else if (append && newItems.length === 0) {
        onNotifyError(`No more photos available for "${q}". Try another keyword!`);
      }
    } finally {
      setSearching(false);
      setLoadingMore(false);
    }
  };

  const handleImport = async (c: CuratedPhotoCandidateDTO) => {
    const draft = edits[c.sourceId] || { title: c.suggestedTitle, tags: c.suggestedTags };
    setImportingId(c.sourceId);
    try {
      const res = await importCuratedPhotoAction({
        sourceId: c.sourceId,
        source: c.source,
        imageUrl: c.imageUrl,
        title: draft.title,
        themeTags: draft.tags,
        photographer: c.photographer,
        downloadLocation: c.downloadLocation,
      });
      if (!res.success) {
        onNotifyError(res.error || 'Failed to upload photo to Media Library.');
        return;
      }
      setImportedIds((prev) => new Set(prev).add(c.sourceId));
      onImportedToLibrary();
      onNotifySuccess(`Uploaded "${draft.title}" to Aria's Media Library!`);
    } finally {
      setImportingId(null);
    }
  };

  const sourceBadgeClass = (src: MediaCuratorSource) => {
    if (src === 'unsplash') return 'bg-neutral-900 text-white';
    if (src === 'facebook_page') return 'bg-blue-600 text-white';
    if (src === 'site_local') return 'bg-[#D4AF37] text-[#0F2421]';
    if (src === 'pexels') return 'bg-emerald-600 text-white';
    if (src === 'pixabay') return 'bg-sky-600 text-white';
    return 'bg-neutral-700 text-white';
  };

  const sourceLabel = (src: MediaCuratorSource) => {
    if (src === 'unsplash') return 'Unsplash';
    if (src === 'facebook_page') return 'FB Page';
    if (src === 'site_local') return 'Site Photos';
    if (src === 'pexels') return 'Pexels';
    if (src === 'pixabay') return 'Pixabay';
    return 'Wikimedia';
  };

  return (
    <div className="space-y-5">
      {/* Header / Source Status */}
      <div className="rounded-2xl bg-gradient-to-br from-[#0F2421] to-[#173631] text-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#E8C868]">
              <Camera size={14} />
              <span>Copyright-Safe Free Photo Curation</span>
            </div>
            <p className="text-xs text-white/80 mt-1 max-w-2xl">
              Search free commercial-safe photo libraries, review AI quality scores, tweak the title &amp; tags, and upload directly into Aria&apos;s Media Library (ready for blogs &amp; Pinterest).
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenMediaLibrary}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-xs font-semibold text-white cursor-pointer"
          >
            <ImageIcon size={14} />
            Open Media Library ({libraryCount})
          </button>
        </div>

        {/* Source Status Pills */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${sourcesStatus.unsplash ? 'bg-emerald-400/20 border-emerald-400/35 text-emerald-200' : 'bg-amber-400/15 border-amber-300/30 text-amber-200'}`}>
            {sourcesStatus.unsplash ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
            Unsplash: {sourcesStatus.unsplash ? 'Connected (Editorial)' : 'Add UNSPLASH_ACCESS_KEY'}
          </span>
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${sourcesStatus.facebookPage ? 'bg-blue-400/20 border-blue-300/40 text-blue-100' : 'bg-white/10 border-white/15 text-white/60'}`}>
            {sourcesStatus.facebookPage ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
            FB Page (Read-Only): {sourcesStatus.facebookPage ? 'Connected' : 'Not Configured'}
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#D4AF37]/25 border border-[#D4AF37]/45 text-[#F6E29B]">
            <CheckCircle2 size={12} />
            Site Photos: {sourcesStatus.siteLocalCount} Curated Local
          </span>
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${sourcesStatus.pixabay ? 'bg-emerald-400/20 border-emerald-400/35 text-emerald-200' : 'bg-amber-400/15 border-amber-300/30 text-amber-200'}`}>
            {sourcesStatus.pixabay ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
            Pixabay: {sourcesStatus.pixabay ? 'Connected (Free)' : 'Add PIXABAY_API_KEY'}
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-400/20 border border-emerald-400/35 text-emerald-200">
            <CheckCircle2 size={12} />
            Wikimedia / Openverse: Active
          </span>
        </div>
      </div>

      {/* Search Card */}
      <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Sri Lanka scenes (e.g. Yala leopard, Galle Fort, Hatton tea trails, Mirissa beach)..."
              className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[#D1D5DB] text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F2421] hover:bg-[#173631] text-[#E8C868] text-sm font-bold shadow-xs disabled:opacity-50 cursor-pointer shrink-0"
          >
            {searching ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
            {searching ? 'Scouting & Scoring...' : 'Scout Free Photos'}
          </button>
        </form>

        {/* Source Filter Checkboxes */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">Quick Themes:</span>
            {PRESET_THEMES.map((theme) => (
              <button
                key={theme}
                type="button"
                disabled={searching}
                onClick={() => runSearch(theme)}
                className="px-2.5 py-1 rounded-full bg-[#FAF8F5] hover:bg-[#F3ECE0] border border-neutral-200 text-[11px] font-medium text-neutral-700 cursor-pointer disabled:opacity-50"
              >
                {theme}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-600">
            <label
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold cursor-pointer"
              title="Exclude Pixabay images flagged as AI-generated or low quality"
            >
              <input
                type="checkbox"
                checked={realPhotosOnly}
                onChange={(e) => setRealPhotosOnly(e.target.checked)}
                className="rounded border-emerald-400 text-emerald-700"
              />
              <span>Real Photos Only (Exclude AI)</span>
            </label>
            {(['unsplash', 'facebook_page', 'site_local', 'pixabay', 'wikimedia_commons'] as MediaCuratorSource[]).map((src) => (
              <label key={src} className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedSources.includes(src)}
                  onChange={() => toggleSource(src)}
                  className="rounded border-neutral-300 text-emerald-700"
                />
                <span>{sourceLabel(src)}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Results Grid */}
      {candidates.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-neutral-500">
            <span>
              Found <strong className="text-neutral-800">{candidates.length}</strong> high-res landscape candidates (ranked by AI editorial fit)
            </span>
            <span>Edit title &amp; tags on any card before clicking Upload</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {candidates.map((c) => {
              const draft = edits[c.sourceId] || { title: c.suggestedTitle, tags: c.suggestedTags };
              const isImported = importedIds.has(c.sourceId);
              const isImporting = importingId === c.sourceId;

              return (
                <div
                  key={c.sourceId}
                  className="rounded-2xl border border-neutral-200 bg-white overflow-hidden flex flex-col shadow-2xs"
                >
                  <div className="relative h-44 bg-neutral-100 overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={c.thumbnailUrl || c.imageUrl}
                      alt={draft.title}
                      className="w-full h-full object-cover"
                    />
                    <span className={`absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full text-[10px] font-bold shadow-xs ${sourceBadgeClass(c.source)}`}>
                      {sourceLabel(c.source)}
                    </span>
                    {c.isAiGenerated && (
                      <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-purple-700/90 text-white text-[10px] font-bold">
                        AI Generated
                      </span>
                    )}
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-black/65 text-[#E8C868] backdrop-blur-xs">
                      AI {c.qualityScore}/10
                    </span>
                    {c.width > 0 && c.height > 0 && (
                      <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/60 text-white text-[10px] font-mono">
                        {c.width}×{c.height}
                      </span>
                    )}
                  </div>

                  <div className="p-3.5 flex-1 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-500">
                      <span className="truncate">By {c.photographer}</span>
                      {c.sourcePageUrl && (
                        <a
                          href={c.sourcePageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-neutral-500 hover:text-neutral-800 shrink-0"
                        >
                          Source <ExternalLink size={10} />
                        </a>
                      )}
                    </div>

                    <p className="text-[11px] text-neutral-600 italic leading-snug">
                      {c.qualityReason}
                    </p>

                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={draft.title}
                        onChange={(e) =>
                          setEdits((prev) => ({
                            ...prev,
                            [c.sourceId]: { ...draft, title: e.target.value },
                          }))
                        }
                        placeholder="Photo title"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 text-xs font-semibold text-neutral-800"
                      />
                      <input
                        type="text"
                        value={draft.tags}
                        onChange={(e) =>
                          setEdits((prev) => ({
                            ...prev,
                            [c.sourceId]: { ...draft, tags: e.target.value },
                          }))
                        }
                        placeholder="Tags (comma-separated)"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-200 text-[11px] text-neutral-600"
                      />
                    </div>

                    <div className="mt-auto pt-2">
                      {isImported ? (
                        <div className="w-full py-2 px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-center gap-1.5">
                          <CheckCircle2 size={14} />
                          In Media Library
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isImporting}
                          onClick={() => handleImport(c)}
                          className="w-full py-2 px-3 rounded-xl bg-[#0F2421] hover:bg-black text-[#E8C868] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {isImporting ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                          {isImporting ? 'Optimizing & Uploading...' : 'Upload to Media Library'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-center pt-2">
            <button
              type="button"
              disabled={loadingMore || searching}
              onClick={() => runSearch(query, page + 1, true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-bold text-neutral-800 shadow-2xs cursor-pointer disabled:opacity-50"
            >
              {loadingMore ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
              {loadingMore ? 'Loading more photos...' : `Load More Photos (Page ${page + 1})`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

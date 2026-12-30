'use server';

import { revalidatePath } from 'next/cache';
import { MediaCuratorService } from '@/services/media-curator.service';
import { MediaCuratorSource } from '@/dtos/media-curator.dto';

export async function getMediaCuratorStatusAction() {
  try {
    return {
      success: true,
      sourcesStatus: MediaCuratorService.getSourcesStatus(),
    };
  } catch (e: any) {
    return {
      success: false,
      error: e?.message || 'Failed to check media curator sources.',
      sourcesStatus: { unsplash: false, facebookPage: false, pixabay: false, siteLocalCount: 0, wikimedia: true, pexels: false },
    };
  }
}

export async function searchCuratedPhotosAction(params: {
  query: string;
  sources?: MediaCuratorSource[];
  limitPerSource?: number;
  realPhotosOnly?: boolean;
  page?: number;
}) {
  try {
    const result = await MediaCuratorService.searchAndCurate(params);
    return { success: true, result };
  } catch (e: any) {
    return {
      success: false,
      error: e?.message || 'Failed to search free travel photos.',
    };
  }
}

export async function importCuratedPhotoAction(params: {
  sourceId: string;
  source: MediaCuratorSource;
  imageUrl: string;
  title: string;
  themeTags: string;
  photographer?: string;
  downloadLocation?: string | null;
}) {
  try {
    const image = await MediaCuratorService.importCandidateToLibrary(params);
    revalidatePath('/admin/ai-workforce');
    return { success: true, image };
  } catch (e: any) {
    return {
      success: false,
      error: e?.message || 'Failed to import photo into Media Library.',
    };
  }
}

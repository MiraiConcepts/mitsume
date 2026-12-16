import { getDocumentAsync } from 'expo-document-picker';
import {
  getPendingResultAsync,
  launchCameraAsync,
  launchImageLibraryAsync,
} from 'expo-image-picker';

import { ingestDocument, ingestPicked } from '@/notes/ingest';
import { showToast } from '@/utils/toast';

import { placeReady } from './place-ready';

import type { EditorHub } from './editor-hub';

const FAILED = {
  camera: 'Couldn’t open the camera: check its permission',
  photos: 'Couldn’t open your photos',
  files: 'Couldn’t open your files',
};

/**
 * Opens the system's camera, photo picker or file picker, and adds what you
 * take or choose where you were when you pressed the button. The pickers need
 * no permission; Android asks for the camera's the first time.
 */
export async function attach(
  from: keyof typeof FAILED,
  hub: EditorHub
): Promise<void> {
  const place = hub.photoSpot();
  if (!place) return;
  try {
    if (from === 'camera') {
      const { assets } = await launchCameraAsync({ mediaTypes: 'images' });
      if (assets) await placeReady(place, assets, ingestPicked);
    } else if (from === 'photos') {
      const { assets } = await launchImageLibraryAsync({
        mediaTypes: 'images',
        allowsMultipleSelection: true,
        orderedSelection: true,
      });
      if (assets) await placeReady(place, assets, ingestPicked);
    } else {
      const { assets } = await getDocumentAsync({ multiple: true });
      if (assets) await placeReady(place, assets, ingestDocument);
    }
  } catch (error) {
    console.warn('mitsume: nothing attached from the', from, error);
    showToast({ icon: 'alert', message: FAILED[from] });
  }
}

/**
 * Android can close the app while the camera is open, if memory is short.
 * What you took is then here at the next start, and goes at the end.
 */
export async function attachPending(hub: EditorHub): Promise<void> {
  const result = await getPendingResultAsync();
  if (!result || !('assets' in result) || !result.assets) return;
  const place = hub.photoSpot();
  if (place) await placeReady(place, result.assets, ingestPicked);
}

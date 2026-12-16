import { useEffect } from 'react';

import { useEditorHub } from './editor-hub';
import { usePasteImages } from './use-paste';

import type { PhotoSpot } from './editor-hub';
import type { PasteScope } from './use-paste';

/**
 * Says where photos go, however they come: pasted (see usePasteImages) or
 * from the bar's buttons. `begin` must be referentially stable.
 */
export function usePhotoSpot(begin: PhotoSpot, scope: PasteScope = 'page') {
  const hub = useEditorHub();
  useEffect(() => hub.addSpot(scope, begin), [hub, scope, begin]);
  usePasteImages(begin, scope);
}

import { requireOptionalNativeModule } from 'expo';

import type { NativeModule } from 'expo';

/** A file another app shared, copied into the app. */
export type SharedFile = { uri: string; name: string; mimeType?: string };

declare class FilesModule extends NativeModule<{ onShared: () => void }> {
  /** What was shared since it was last asked, and how many couldn't be read. */
  takeShared(): Promise<{ files: SharedFile[]; unreadable: number }>;
  /** Puts the file itself on the clipboard, by its `content://` address. */
  copyFile(uri: string, mimeType: string, name: string): Promise<void>;
  /** Android's list of apps to send a file to, by its `content://` address. */
  shareFile(uri: string, mimeType: string, name: string): Promise<void>;
  /** Takes out of a `file://` photo where it was taken. */
  removeLocation(uri: string): Promise<void>;
  saveToGallery(uri: string, mimeType: string, name: string): Promise<void>;
}

/** Null in an app built before it was there. Android only. */
export default requireOptionalNativeModule<FilesModule>('MitsumeFiles');

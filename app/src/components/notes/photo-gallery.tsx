import { Image } from 'expo-image';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Flash } from './flash';

import { Spacing, theme } from '@/constants/theme';
import { masonry } from '@/notes/masonry';
import { isFileItem } from '@/notes/types';
import { useBlobUrl } from '@/notes/use-blob-url';

import { FileRow } from './file-card';
import { SelectedEdge } from './selected-edge';
import { cardMark } from './use-photo-menu';

import type { ImageItem } from '@/notes/types';

/** However few photos there are, so one tall one can't fill the notes. */
const COLUMNS = 2;
/** Longer ones (a screenshot of a whole page) show their top. */
const TALLEST = 2;

const sizeOf = ({ displayW: w, displayH: h }: ImageItem) => ({
  w,
  h: Math.min(h, w * TALLEST),
});

/**
 * The photos of a section of the notes, side by side: small, as each is on
 * the canvas too. Pressing one shows it there or, on a phone, full screen.
 * Attached files follow them, each in a row of its own; pressing one opens it.
 */
export function PhotoGallery({
  photos,
  selectedId,
  onCanvas,
  onPress,
  onHold,
  register,
}: {
  photos: ImageItem[];
  selectedId: string | null;
  /** Pressing one shows it on the canvas, not over the whole screen. */
  onCanvas: boolean;
  onPress: (id: string) => void;
  /** Held down (a long press, or a long click): copies it. */
  onHold: (photo: ImageItem) => void;
  /** Hears each photo's view, to scroll to it. */
  register: (id: string, view: View | null) => void;
}) {
  const columns = useMemo(() => {
    const pictures = photos.filter((photo) => !isFileItem(photo));
    return pictures.length > 0 ? masonry(pictures, COLUMNS, sizeOf) : [];
  }, [photos]);
  return (
    <View style={styles.gallery}>
      {columns.length > 0 && (
        <View style={styles.columns}>
          {columns.map((column, index) => (
            <View key={index} style={styles.column}>
              {column.map((photo) => (
                <Photo
                  key={photo.id}
                  photo={photo}
                  selected={photo.id === selectedId}
                  label={onCanvas ? 'Photo, show on the canvas' : 'Photo, open'}
                  onPress={() => onPress(photo.id)}
                  onHold={() => onHold(photo)}
                  register={(view) => register(photo.id, view)}
                />
              ))}
            </View>
          ))}
        </View>
      )}
      {photos.filter(isFileItem).map((file) => (
        <FileRow
          key={file.id}
          file={file}
          selected={file.id === selectedId}
          onPress={() => onPress(file.id)}
          register={(view) => register(file.id, view)}
        />
      ))}
    </View>
  );
}

function Photo({
  photo,
  selected,
  label,
  onPress,
  onHold,
  register,
}: {
  photo: ImageItem;
  selected: boolean;
  label: string;
  onPress: () => void;
  onHold: () => void;
  register: (view: View | null) => void;
}) {
  const url = useBlobUrl(photo.displayHash);
  const { border } = theme;
  const { w, h } = sizeOf(photo);
  return (
    <Pressable
      ref={register}
      {...cardMark(photo.id)}
      accessibilityRole="imagebutton"
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onHold}
      // Keyboard focus belongs to the note fields.
      focusable={false}
      tabIndex={-1}
    >
      <Image
        source={url ? { uri: url } : null}
        style={[styles.photo, { aspectRatio: w / h, borderColor: border }]}
        contentFit="cover"
        contentPosition="top"
      />
      {selected && <SelectedEdge />}
      <Flash id={photo.id} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gallery: {
    gap: Spacing.two,
    pointerEvents: 'box-none',
  },
  columns: {
    flexDirection: 'row',
    gap: Spacing.two,
    // Presses between the photos are for the notes behind them.
    pointerEvents: 'box-none',
  },
  column: {
    flex: 1,
    gap: Spacing.two,
    pointerEvents: 'box-none',
  },
  photo: {
    width: '100%',
    borderRadius: Spacing.one,
    // So a pale one still has an edge on a pale page.
    borderWidth: StyleSheet.hairlineWidth,
    // Until it has loaded, and behind a see-through one.
    backgroundColor: theme.backgroundElement,
  },
});

import { Image } from 'expo-image';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PlaceholderColor, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { masonry } from '@/notes/masonry';
import { useBlobUrl } from '@/notes/use-blob-url';

import { SelectedEdge } from './selected-edge';

import type { ImageItem } from '@/notes/types';

/** However few photos there are, so one tall one can't fill the notes. */
const COLUMNS = 3;
/** Longer ones (a screenshot of a whole page) show their top. */
const TALLEST = 2;

const sizeOf = ({ displayW: w, displayH: h }: ImageItem) => ({
  w,
  h: Math.min(h, w * TALLEST),
});

/**
 * The photos of a section of the notes, side by side: small, as each is on
 * the canvas too. Pressing one shows it there.
 */
export function PhotoGallery({
  photos,
  selectedId,
  onPress,
  register,
}: {
  photos: ImageItem[];
  selectedId: string | null;
  onPress: (id: string) => void;
  /** Hears each photo's view, to scroll to it. */
  register: (id: string, view: View | null) => void;
}) {
  const columns = useMemo(() => masonry(photos, COLUMNS, sizeOf), [photos]);
  return (
    <View style={styles.columns}>
      {columns.map((column, index) => (
        <View key={index} style={styles.column}>
          {column.map((photo) => (
            <Photo
              key={photo.id}
              photo={photo}
              selected={photo.id === selectedId}
              onPress={() => onPress(photo.id)}
              register={(view) => register(photo.id, view)}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

function Photo({
  photo,
  selected,
  onPress,
  register,
}: {
  photo: ImageItem;
  selected: boolean;
  onPress: () => void;
  register: (view: View | null) => void;
}) {
  const url = useBlobUrl(photo.displayHash);
  const { border } = useTheme();
  const { w, h } = sizeOf(photo);
  return (
    <Pressable
      ref={register}
      accessibilityRole="imagebutton"
      accessibilityLabel="Photo, show on the canvas"
      onPress={onPress}
      // Keyboard focus belongs to the note fields.
      focusable={false}
    >
      <Image
        source={url ? { uri: url } : null}
        style={[styles.photo, { aspectRatio: w / h, borderColor: border }]}
        contentFit="cover"
        contentPosition="top"
      />
      {selected && <SelectedEdge />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
    // Until it has loaded.
    backgroundColor: PlaceholderColor,
  },
});

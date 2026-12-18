import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FileIcon, LeafIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DangerColor, OnAccentColor, Spacing, theme } from '@/constants/theme';
import { useDismiss } from '@/hooks/use-dismiss';
import { deleteArchivedWithBlobs } from '@/notes/delete-item';
import { isFileItem, isTextItem } from '@/notes/types';
import { useBlobUrl } from '@/notes/use-blob-url';
import { useYSnapshot } from '@/notes/use-y-snapshot';
import { showToast } from '@/utils/toast';

import { PageTitle } from './page-title';

import type { NotesStore } from '@/notes/store';
import type { CanvasItem, ImageItem } from '@/notes/types';

/** As many photos of one thing as fit a phone. */
const MOST_PHOTOS = 4;
const PHOTO = 64;

type Archived = ReturnType<NotesStore['listArchive']>[number];

/**
 * In place of the open leaf: all that was archived, the latest first, to put
 * back or delete for good. Esc or Android's back goes back to the leaf.
 */
export function ArchiveScreen({
  store,
  fallbackId,
  onClose,
}: {
  store: NotesStore;
  /** Where cards go whose own leaf is gone. */
  fallbackId: string;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  useDismiss(onClose);
  // Both say when there is something new to list.
  const cards = useYSnapshot<unknown>(store.archive);
  const leaves = useYSnapshot<unknown>(store.leaves);
  const all = useMemo(
    () => store.listArchive(),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the snapshots ARE the store's change signal
    [store, cards, leaves]
  );
  // Asking whether to delete this one.
  const [asking, setAsking] = useState<string | null>(null);

  const putBack = (entry: Archived) => {
    if (entry.kind === 'leaf') {
      store.restoreLeaf(entry.leaf.id);
      return showToast({ icon: 'check', message: 'Leaf is back' });
    }
    const { id, leafId } = entry.cards;
    const to = store.restoreCards(id, fallbackId);
    if (to === null) return;
    showToast({
      icon: 'check',
      message:
        to === leafId ? 'Back in its leaf' : 'Its leaf is gone: in this one',
    });
  };

  return (
    <ThemedView style={styles.root}>
      <FlatList
        data={all}
        keyExtractor={(entry) => partsOf(entry).id}
        contentContainerStyle={[
          styles.page,
          {
            paddingTop: Spacing.four + insets.top,
            paddingBottom: Spacing.four + insets.bottom,
            paddingRight: Spacing.four + insets.right,
          },
        ]}
        ListHeaderComponent={
          <View style={styles.top}>
            <PageTitle>Archive</PageTitle>
          </View>
        }
        ListEmptyComponent={
          <ThemedText themeColor="textSecondary">
            Nothing here. What you archive stays until you delete it here.
          </ThemedText>
        }
        renderItem={({ item: entry }) => {
          const { id } = partsOf(entry);
          return (
            <Entry
              entry={entry}
              asking={asking === id}
              onAsk={(ask) => setAsking(ask ? id : null)}
              onPutBack={() => putBack(entry)}
              onDelete={() => {
                setAsking(null);
                void deleteArchivedWithBlobs(store, id);
              }}
            />
          );
        }}
      />
    </ThemedView>
  );
}

const partsOf = (entry: Archived) =>
  entry.kind === 'leaf' ? entry.leaf : entry.cards;

/** What it is, in a few words. */
function nameOf(entry: Archived): string {
  if (entry.kind === 'leaf') return 'Leaf';
  const { items, whole } = entry.cards;
  const [only] = items;
  if (items.length === 1)
    return isTextItem(only) ? 'Note' : isFileItem(only) ? 'File' : 'Photo';
  if (whole) {
    const starts = items.filter(({ section }, i) => i > 0 && section).length;
    return starts > 0 ? `${starts + 1} sections` : 'Section';
  }
  return `${items.length} cards`;
}

const dateOf = (at: number): string =>
  new Date(at).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

function Entry({
  entry,
  asking,
  onAsk,
  onPutBack,
  onDelete,
}: {
  entry: Archived;
  asking: boolean;
  onAsk: (ask: boolean) => void;
  onPutBack: () => void;
  onDelete: () => void;
}) {
  const { at, icon, items } = partsOf(entry);
  const texts = items
    .filter(isTextItem)
    .map(({ text }) => text.trim())
    .filter(Boolean);
  const files = items.filter(isFileItem);
  const photos = items.filter(isPhoto);
  const more = photos.length - MOST_PHOTOS;
  return (
    <View style={[styles.entry, { borderTopColor: theme.border }]}>
      <View style={styles.head}>
        <LeafIcon name={icon} size={20} />
        <ThemedText style={styles.name}>{nameOf(entry)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {dateOf(at)}
        </ThemedText>
      </View>
      {texts.length > 0 && (
        <ThemedText type="small" numberOfLines={3}>
          {texts.join('\n')}
        </ThemedText>
      )}
      {files.map((file) => (
        <View key={file.id} style={styles.file}>
          <FileIcon size={16} color={theme.textSecondary} />
          <ThemedText type="small" numberOfLines={1} style={styles.name}>
            {file.name}
          </ThemedText>
        </View>
      ))}
      {photos.length > 0 && (
        <View style={styles.photos}>
          {photos.slice(0, MOST_PHOTOS).map((photo) => (
            <Thumb key={photo.id} hash={photo.displayHash} />
          ))}
          {more > 0 && (
            <ThemedText type="small" themeColor="textSecondary">
              +{more}
            </ThemedText>
          )}
        </View>
      )}
      {asking && (
        <ThemedText type="small">
          Delete it for good? This can’t be undone.
        </ThemedText>
      )}
      <View style={styles.actions}>
        {asking ? (
          <>
            <Action label="Delete" danger onPress={onDelete} />
            <Action label="Cancel" onPress={() => onAsk(false)} />
          </>
        ) : (
          <>
            <Action label="Put back" onPress={onPutBack} />
            <Action label="Delete for good" onPress={() => onAsk(true)} />
          </>
        )}
      </View>
    </View>
  );
}

const isPhoto = (item: CanvasItem): item is ImageItem =>
  !isTextItem(item) && !isFileItem(item);

function Thumb({ hash }: { hash: string }) {
  const url = useBlobUrl(hash);
  return (
    <Image
      source={url ? { uri: url } : null}
      style={styles.photo}
      contentFit="cover"
    />
  );
}

function Action({
  label,
  danger = false,
  onPress,
}: {
  label: string;
  danger?: boolean;
  onPress: () => void;
}) {
  return (
    <Tap
      accessibilityRole="button"
      onPress={onPress}
      hover={!danger}
      style={[
        styles.action,
        { borderColor: danger ? DangerColor : theme.border },
        danger && styles.danger,
      ]}
    >
      <ThemedText
        type="small"
        themeColor="textSecondary"
        style={danger && styles.onDanger}
      >
        {label}
      </ThemedText>
    </Tap>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  page: {
    paddingLeft: Spacing.four,
    maxWidth: 520,
    width: '100%',
  },
  top: {
    marginBottom: Spacing.four,
  },
  entry: {
    gap: Spacing.two,
    paddingVertical: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  name: {
    flex: 1,
  },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  photos: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  photo: {
    width: PHOTO,
    height: PHOTO,
    borderRadius: Spacing.one,
    backgroundColor: theme.backgroundElement,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingTop: Spacing.one,
  },
  action: {
    height: 40,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
  },
  danger: {
    backgroundColor: DangerColor,
  },
  // Dark ink, as on the accent: the palette's red is too light for white.
  onDanger: {
    color: OnAccentColor,
  },
});

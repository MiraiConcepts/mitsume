import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { SearchIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { AccentColor, FontFamily, Spacing, theme } from '@/constants/theme';
import { fetchPicture } from '@/notes/fetch-picture';
import { findPictures } from '@/notes/find-pictures';
import { isComposing } from '@/utils/keys';

import type { Room } from './rail-popover';
import type { Picture, Pictures } from '@/notes/find-pictures';
import type { IngestedImage } from '@/notes/types';
import type { TextStyle } from 'react-native';

const FIELD = 56;
const FOOT = 44;
const GAP = Spacing.two;

/**
 * SPIKE: the pictures found for a `/crocs` line. Press one, or walk them with
 * the arrow keys and press Enter; other words in the field look again.
 */
export function PicturePicker({
  room,
  words,
  onPick,
}: {
  room: Room;
  words: string;
  onPick: (picture: IngestedImage) => void;
}) {
  const [typed, setTyped] = useState(words);
  const [asked, setAsked] = useState(words);
  const [answer, setAnswer] = useState<{
    asked: string;
    pictures: Pictures;
  } | null>(null);
  const [on, setOn] = useState(0);
  // The one being downloaded, and one that couldn't be.
  const [getting, setGetting] = useState<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const list = useRef<ScrollView>(null);
  // Closed while it downloads: then it isn't wanted any more.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    void findPictures(asked).then((pictures) => {
      if (live) setAnswer({ asked, pictures });
    });
    return () => {
      live = false;
    };
  }, [asked]);

  const pictures = answer?.asked === asked ? answer.pictures : null;
  const found = pictures?.found ?? [];
  const columns = room.width >= 480 ? 4 : 3;
  const tile = Math.floor(
    (room.width - 2 * Spacing.three - (columns - 1) * GAP) / columns
  );

  const pick = async (picture: Picture) => {
    if (getting !== null) return;
    setGetting(picture.id);
    setBroken(null);
    try {
      const kept = await fetchPicture(picture);
      if (open.current) onPick(kept);
    } catch (error) {
      console.warn('mitsume: could not get the picture', error);
      setBroken(picture.id);
    }
    setGetting(null);
  };
  const look = () => {
    const next = typed.trim();
    if (next === asked) {
      if (found[on]) void pick(found[on]);
    } else if (next) {
      setAsked(next);
      setOn(0);
      setBroken(null);
      list.current?.scrollTo({ y: 0, animated: false });
    }
  };
  const walk = (by: number) => {
    const next = Math.max(0, Math.min(found.length - 1, on + by));
    setOn(next);
    const row = Math.floor(next / columns);
    list.current?.scrollTo({
      y: Math.max(0, (row - 1) * (tile + GAP)),
      animated: false,
    });
  };
  const steps: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -columns,
    ArrowDown: columns,
  };

  const say =
    broken !== null
      ? 'That one could not be downloaded. Try another.'
      : !pictures
        ? null
        : pictures.failed
          ? 'The picture libraries could not be reached.'
          : pictures.usedUp
            ? 'Openverse is used up for today: only Wikimedia is shown.'
            : found.length === 0
              ? 'Nothing found'
              : null;

  return (
    <View style={{ width: room.width }}>
      <View style={styles.search}>
        <SearchIcon size={20} color={theme.textSecondary} />
        <TextInput
          accessibilityLabel="Find pictures"
          value={typed}
          onChangeText={setTyped}
          onSubmitEditing={look}
          submitBehavior="submit"
          onKeyPress={(e) => {
            const by = steps[e.nativeEvent.key];
            // With other words typed, the arrows are for those.
            if (!by || typed.trim() !== asked || isComposing(e.nativeEvent))
              return;
            e.preventDefault();
            walk(by);
          }}
          placeholder="Find pictures"
          placeholderTextColor={theme.textSecondary}
          selectionColor={AccentColor}
          autoCapitalize="none"
          returnKeyType="search"
          // On Android the keyboard would cover the pictures.
          autoFocus={Platform.OS === 'web'}
          style={styles.field}
        />
      </View>
      <ScrollView
        ref={list}
        keyboardShouldPersistTaps="handled"
        style={{ height: Math.max(tile, room.height - FIELD - FOOT) }}
        contentContainerStyle={styles.grid}
      >
        {!pictures && (
          <ActivityIndicator color={AccentColor} style={styles.wait} />
        )}
        {found.map((picture, index) => (
          <Tap
            key={picture.id}
            accessibilityLabel={picture.title}
            hover={false}
            focusable={false}
            tabIndex={-1}
            onPress={() => {
              setOn(index);
              void pick(picture);
            }}
            style={[
              styles.tile,
              { width: tile, height: tile },
              Platform.OS === 'web' && index === on && styles.on,
              broken === picture.id && styles.broken,
            ]}
          >
            <Image
              source={{ uri: picture.thumb }}
              contentFit="cover"
              recyclingKey={picture.id}
              style={StyleSheet.absoluteFill}
            />
            {getting === picture.id && (
              <View style={styles.getting}>
                <ActivityIndicator color={AccentColor} />
              </View>
            )}
          </Tap>
        ))}
      </ScrollView>
      <View style={styles.foot}>
        <ThemedText
          type="small"
          themeColor="textSecondary"
          numberOfLines={2}
          style={styles.say}
        >
          {say}
        </ThemedText>
        <Tap
          accessibilityRole="link"
          onPress={() =>
            void Linking.openURL(
              `https://www.google.com/search?udm=2&q=${encodeURIComponent(asked)}`
            )
          }
          style={styles.google}
        >
          <ThemedText type="small" style={{ color: theme.link }}>
            Search Google
          </ThemedText>
        </Tap>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    height: FIELD,
    paddingHorizontal: Spacing.three,
  },
  field: {
    flex: 1,
    height: '100%',
    padding: 0,
    color: theme.text,
    fontFamily: FontFamily,
    fontSize: 18,
    ...Platform.select({
      web: { outlineStyle: 'none' } as unknown as TextStyle,
    }),
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
  wait: {
    flex: 1,
    paddingTop: Spacing.five,
  },
  tile: {
    borderRadius: Spacing.one,
    overflow: 'hidden',
    backgroundColor: theme.backgroundSelected,
  },
  on: {
    boxShadow: `0 0 0 2px ${AccentColor}`,
  },
  broken: {
    opacity: 0.3,
  },
  getting: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    height: FOOT,
    paddingHorizontal: Spacing.three,
  },
  say: {
    flex: 1,
  },
  google: {
    padding: Spacing.one,
    borderRadius: Spacing.one,
  },
});

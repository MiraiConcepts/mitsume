import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExportIcon } from '@/components/icons';
import { Tap } from '@/components/tap';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { AccentColor, OnAccentColor, Spacing, theme } from '@/constants/theme';
import { useDismiss } from '@/hooks/use-dismiss';
import { saveMarkdown } from '@/notes/save-markdown';
import { useSyncStatus } from '@/notes/use-sync-status';
import { useYSnapshot } from '@/notes/use-y-snapshot';
import { setSettings, useSettings } from '@/settings/settings';

import { PageTitle } from './page-title';

// Not from expo-constants: Metro caches what that says over a new version.
import app from '../../../app.json';

import type { NotesHandle } from '@/notes/doc';
import type { ReactNode } from 'react';

const DAYS = [
  ['1', '1 day'],
  ['7', '7 days'],
  ['30', '30 days'],
] as const;

const TEXT_SIZES = [
  ['small', 'Small'],
  ['medium', 'Medium'],
  ['large', 'Large'],
] as const;

/**
 * In place of the open leaf: what you can set on this device, and how it is
 * doing. Esc or Android's back goes back to the leaf, as does the rail.
 */
export function SettingsScreen({
  handle,
  onClose,
}: {
  handle: NotesHandle;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { textSize, crossOut } = useSettings();
  const sync = useSyncStatus(handle.provider);
  // The one thing here that is for every device: they clear the same notes.
  useYSnapshot<unknown>(handle.store.prefs);
  const days = String(handle.store.temporalDays());
  useDismiss(onClose);

  const onExport = () =>
    void saveMarkdown(handle.store.exportMarkdown()).catch((error) =>
      console.warn('mitsume: could not export', error)
    );

  return (
    <ThemedView style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.page,
          {
            paddingTop: Spacing.four + insets.top,
            paddingBottom: Spacing.four + insets.bottom,
            paddingRight: Spacing.four + insets.right,
          },
        ]}
      >
        <PageTitle>Settings</PageTitle>
        <Choice
          label="Text size"
          options={TEXT_SIZES}
          value={textSize}
          onChange={(next) => setSettings({ textSize: next })}
        />
        <Choice
          label="Clear a temporal leaf's sections after"
          options={DAYS}
          value={days as (typeof DAYS)[number][0]}
          onChange={(next) => handle.store.setTemporalDays(Number(next))}
        />
        <View>
          <Row
            label="Cross out ticked items"
            role="switch"
            checked={crossOut}
            onPress={() => setSettings({ crossOut: !crossOut })}
          >
            <View
              style={[
                styles.track,
                {
                  backgroundColor: crossOut
                    ? AccentColor
                    : theme.backgroundSelected,
                },
              ]}
            >
              <View
                style={[
                  styles.knob,
                  crossOut
                    ? { alignSelf: 'flex-end', backgroundColor: OnAccentColor }
                    : { backgroundColor: theme.textSecondary },
                ]}
              />
            </View>
          </Row>
          <Row
            label="Export as Markdown"
            about="Text only, without photos and files"
            role="button"
            onPress={onExport}
          >
            <ExportIcon color={theme.textSecondary} />
          </Row>
          <Row label="Sync">
            <ThemedText type="small" themeColor="textSecondary">
              {sync}
            </ThemedText>
          </Row>
          <Row label="Version">
            <ThemedText type="small" themeColor="textSecondary">
              {app.expo.version}
              {__DEV__ ? ' dev' : ''}
            </ThemedText>
          </Row>
        </View>
      </ScrollView>
    </ThemedView>
  );
}

/** One of a few, side by side; the one that's set has the accent color. */
function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <View style={styles.choice}>
      <ThemedText>{label}</ThemedText>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={[styles.options, { backgroundColor: theme.backgroundSelected }]}
      >
        {options.map(([option, name]) => {
          const on = option === value;
          return (
            <Tap
              key={option}
              accessibilityRole="radio"
              accessibilityLabel={name}
              aria-checked={on}
              hover={false}
              onPress={() => onChange(option)}
              style={[styles.option, on && styles.on]}
            >
              <ThemedText
                type="small"
                themeColor="textSecondary"
                style={on && styles.onText}
              >
                {name}
              </ThemedText>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

/** A line of the list; with `onPress` the whole of it is the button. */
function Row({
  label,
  about,
  role,
  checked,
  onPress,
  children,
}: {
  label: string;
  about?: string;
  role?: 'button' | 'switch';
  checked?: boolean;
  onPress?: () => void;
  children: ReactNode;
}) {
  const style = [styles.row, { borderTopColor: theme.border }];
  const content = (
    <>
      <View style={styles.words}>
        <ThemedText>{label}</ThemedText>
        {about && (
          <ThemedText themeColor="textSecondary" style={styles.about}>
            {about}
          </ThemedText>
        )}
      </View>
      {children}
    </>
  );
  if (!onPress) return <View style={style}>{content}</View>;
  return (
    <Tap
      accessibilityRole={role}
      accessibilityLabel={label}
      aria-checked={checked}
      hover={false}
      onPress={onPress}
      style={style}
    >
      {content}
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
    gap: Spacing.four,
  },
  choice: {
    gap: Spacing.two,
  },
  options: {
    flexDirection: 'row',
    gap: Spacing.half,
    padding: Spacing.half,
    borderRadius: Spacing.one + Spacing.half,
  },
  option: {
    flex: 1,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.one,
  },
  on: {
    backgroundColor: AccentColor,
  },
  onText: {
    color: OnAccentColor,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: 56,
    paddingVertical: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  words: {
    flex: 1,
  },
  about: {
    fontSize: 12,
    lineHeight: 16,
  },
  track: {
    width: 44,
    height: 26,
    padding: 3,
    borderRadius: 13,
  },
  knob: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
});

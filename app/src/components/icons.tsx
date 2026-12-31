// The app's icons, from constants/icon-paths, as React Native SVG.
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import {
  AddBody,
  AlertBody,
  ArchiveBody,
  SaveBody,
  ShareBody,
  AttachBody,
  BreakBody,
  CameraBody,
  CanvasBody,
  CheckBody,
  CheckboxBody,
  CopyBody,
  FileBody,
  GripBody,
  LinkBody,
  MinusBody,
  NotesBody,
  PhotoBody,
  PlayBody,
  PlusBody,
  ChangeIconBody,
  MoveDownBody,
  MoveUpBody,
  PinBody,
  TimerBody,
  TidyAllBody,
  TidyBody,
  ExportBody,
  LeafIconBodies,
  BackBody,
  SearchBody,
  SettingsBody,
  TASK_VIEW,
  TaskDoneBody,
  TaskOpenBody,
} from '@/constants/icon-paths';

import { IconColors, leafColor } from '@/constants/leaf-colors';
import { AccentColor, theme } from '@/constants/theme';
import { nameInMore } from '@/notes/leaf-icon-name';
import { useMoreIcons } from '@/notes/more-icons';

import type { LeafIconName } from '@/constants/icon-paths';

type IconProps = { size?: number; color: string };
const C = IconColors;

const svg = (body: string, size: number, color: string, view = '0 0 256 256') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" width="${size}" height="${size}">${body.replace(
    /currentColor/g,
    color
  )}</svg>`;

/**
 * An icon in `own`, the color of what it does, which is the same wherever that
 * is; or in the `color` it is given.
 */
const icon = (body: string, own: string = theme.textSecondary) =>
  function Icon({ size = 24, color = own }: Partial<IconProps>) {
    return <SvgXml xml={svg(body, size, color)} />;
  };

export const AlertIcon = icon(AlertBody, C.red);
export const AddIcon = icon(AddBody, C.pink);
export const AttachIcon = icon(AttachBody, C.orange);
export const BreakIcon = icon(BreakBody, C.purple);
export const CameraIcon = icon(CameraBody, C.cyan);
export const CanvasIcon = icon(CanvasBody);
export const CheckIcon = icon(CheckBody, C.green);
export const CheckboxIcon = icon(CheckboxBody, AccentColor);
export const CopyIcon = icon(CopyBody, C.blue);
export const FileIcon = icon(FileBody);
export const GripIcon = icon(GripBody);
export const LinkIcon = icon(LinkBody);
export const MinusIcon = icon(MinusBody);
export const NotesIcon = icon(NotesBody);
export const PhotoIcon = icon(PhotoBody, C.pink);
export const PlayIcon = icon(PlayBody);
export const PlusIcon = icon(PlusBody);
export const ChangeIconIcon = icon(ChangeIconBody, C.pink);
export const ArchiveIcon = icon(ArchiveBody, C.orange);
export const SaveIcon = icon(SaveBody, C.teal);
export const ShareIcon = icon(ShareBody, C.pink);
export const TidyIcon = icon(TidyBody, C.teal);
export const TidyAllIcon = icon(TidyAllBody, C.purple);
export const MoveUpIcon = icon(MoveUpBody);
export const PinIcon = icon(PinBody, C.blue);
export const TimerIcon = icon(TimerBody);
export const MoveDownIcon = icon(MoveDownBody);
export const ExportIcon = icon(ExportBody);
export const BackIcon = icon(BackBody);
export const SearchIcon = icon(SearchBody);
export const SettingsIcon = icon(SettingsBody, C.grey);

export function TaskIcon({
  checked,
  size = 24,
  color,
}: IconProps & { checked: boolean }) {
  const body = checked ? TaskDoneBody : TaskOpenBody;
  return <SvgXml xml={svg(body, size, color, TASK_VIEW)} />;
}

/**
 * A leaf's icon by stored name, in its own color. Unknown names (e.g. from a
 * newer doc) fall back to the first leaf's icon rather than crashing.
 */
export function LeafIcon({ name, size = 24 }: { name: string; size?: number }) {
  const inMore = nameInMore(name);
  const more = useMoreIcons(inMore !== null);
  if (inMore !== null && more === 'loading')
    return <View style={{ width: size, height: size }} />;
  const extra =
    inMore !== null && typeof more === 'object' ? more[inMore]?.[0] : undefined;
  const known = (name in LeafIconBodies ? name : 'book') as LeafIconName;
  const body = extra ?? LeafIconBodies[known];
  return <SvgXml xml={svg(body, size, leafColor(extra ? name : known))} />;
}

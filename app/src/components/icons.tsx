// The app's icons, from constants/icon-paths, as React Native SVG.
import { SvgXml } from 'react-native-svg';

import {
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
  LinkBody,
  MinusBody,
  NotesBody,
  PhotoBody,
  PlayBody,
  PlusBody,
  UndoBody,
  ChangeIconBody,
  MoveDownBody,
  MoveUpBody,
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

import type { LeafIconName } from '@/constants/icon-paths';

type IconProps = { size?: number; color: string };

const svg = (body: string, size: number, color: string, view = '0 0 24 24') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" width="${size}" height="${size}">${body.replace(
    /currentColor/g,
    color
  )}</svg>`;

const icon = (body: string) =>
  function Icon({ size = 24, color }: IconProps) {
    return <SvgXml xml={svg(body, size, color)} />;
  };

export const AlertIcon = icon(AlertBody);
export const AttachIcon = icon(AttachBody);
export const BreakIcon = icon(BreakBody);
export const CameraIcon = icon(CameraBody);
export const CanvasIcon = icon(CanvasBody);
export const CheckIcon = icon(CheckBody);
export const CheckboxIcon = icon(CheckboxBody);
export const CopyIcon = icon(CopyBody);
export const FileIcon = icon(FileBody);
export const LinkIcon = icon(LinkBody);
export const MinusIcon = icon(MinusBody);
export const NotesIcon = icon(NotesBody);
export const PhotoIcon = icon(PhotoBody);
export const PlayIcon = icon(PlayBody);
export const PlusIcon = icon(PlusBody);
export const UndoIcon = icon(UndoBody);
export const ChangeIconIcon = icon(ChangeIconBody);
export const ArchiveIcon = icon(ArchiveBody);
export const SaveIcon = icon(SaveBody);
export const ShareIcon = icon(ShareBody);
export const TidyIcon = icon(TidyBody);
export const TidyAllIcon = icon(TidyAllBody);
export const MoveUpIcon = icon(MoveUpBody);
export const MoveDownIcon = icon(MoveDownBody);
export const ExportIcon = icon(ExportBody);
export const BackIcon = icon(BackBody);
export const SearchIcon = icon(SearchBody);
export const SettingsIcon = icon(SettingsBody);

export function TaskIcon({
  checked,
  size = 24,
  color,
}: IconProps & { checked: boolean }) {
  const body = checked ? TaskDoneBody : TaskOpenBody;
  return <SvgXml xml={svg(body, size, color, TASK_VIEW)} />;
}

/**
 * A leaf's rail icon by stored name. Unknown names (e.g. from a newer
 * doc) fall back to the first leaf's icon rather than crashing.
 */
export function LeafIcon({
  name,
  size = 24,
  color,
}: IconProps & { name: string }) {
  const body = LeafIconBodies[name as LeafIconName] ?? LeafIconBodies.book;
  return <SvgXml xml={svg(body, size, color)} />;
}

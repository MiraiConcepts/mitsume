// Basil icons (https://icon-sets.iconify.design/basil/) rendered in-app as React
// Native SVG. Path data lives in constants/icon-paths. Props mirror the old
// lucide API (`size`, `color`) to keep call sites simple.
import { SvgXml } from 'react-native-svg';

import {
  AddOutlineBody,
  AlertBody,
  AttachBody,
  FileBody,
  BreakBody,
  CheckBody,
  CameraBody,
  PhotoBody,
  CheckboxBody,
  CopyBody,
  LeafIconBodies,
  LinkBody,
  MinusBody,
  PlayBody,
  PlusBody,
  TrashBody,
  UndoBody,
} from '@/constants/icon-paths';

import type { LeafIconName } from '@/constants/icon-paths';

type IconProps = { size?: number; color: string };

const svg = (body: string, size: number, color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}">${body.replace(
    /currentColor/g,
    color
  )}</svg>`;

export function AddIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(AddOutlineBody, size, color)} />;
}

export function MinusIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(MinusBody, size, color)} />;
}

export function PlusIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(PlusBody, size, color)} />;
}

export function CheckboxIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(CheckboxBody, size, color)} />;
}

export function BreakIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(BreakBody, size, color)} />;
}

export function PhotoIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(PhotoBody, size, color)} />;
}

export function CameraIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(CameraBody, size, color)} />;
}

export function AttachIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(AttachBody, size, color)} />;
}

export function FileIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(FileBody, size, color)} />;
}

export function CheckIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(CheckBody, size, color)} />;
}

export function AlertIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(AlertBody, size, color)} />;
}

export function TrashIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(TrashBody, size, color)} />;
}

export function CopyIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(CopyBody, size, color)} />;
}

export function LinkIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(LinkBody, size, color)} />;
}

export function PlayIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(PlayBody, size, color)} />;
}

export function UndoIcon({ size = 24, color }: IconProps) {
  return <SvgXml xml={svg(UndoBody, size, color)} />;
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

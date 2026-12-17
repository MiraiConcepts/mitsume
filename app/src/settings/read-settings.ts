/** What you set on this device; it isn't synced, as screens differ. */
export type Settings = {
  /** Of the notes; a card's text keeps its size, which its shape goes by. */
  textSize: 'small' | 'medium' | 'large';
  /** In the notes; cards always do. */
  crossOut: boolean;
};

export const DEFAULTS: Settings = {
  textSize: 'medium',
  crossOut: true,
};

/** Takes what was saved, leaving out anything this version doesn't know. */
export function readSettings(text: string | null): Settings {
  let saved: Partial<Record<keyof Settings, unknown>> = {};
  try {
    saved = (text && JSON.parse(text)) || {};
  } catch {
    // Damaged: start afresh.
  }
  const { textSize, crossOut } = saved;
  return {
    textSize:
      textSize === 'small' || textSize === 'large'
        ? textSize
        : DEFAULTS.textSize,
    crossOut: typeof crossOut === 'boolean' ? crossOut : DEFAULTS.crossOut,
  };
}

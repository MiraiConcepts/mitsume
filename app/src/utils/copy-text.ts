/** Native twin of copy-text.web.ts: there is no clipboard module in V1. */
export const CAN_COPY = false;
export const copyText = async (_text: string): Promise<void> => {};

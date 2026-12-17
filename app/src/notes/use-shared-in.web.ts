import type { SharedFile } from '../../modules/mitsume-files';

const NOTHING = { files: [] as SharedFile[], done: () => {} };

/** Native only: a web app is no place Android shares to. */
export const useSharedIn = () => NOTHING;

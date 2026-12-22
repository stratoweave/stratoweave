import type { Planning } from '#lib/software/planning-form.ts';

declare global {
  namespace App {
    interface PageState {
      /** For the New campaign page: the devices to start it with. */
      devices?: string[];
      /** For the New campaign page, from Copy: the campaign copied, its
       * schedule, pace and limits, and the image each of `devices` installed
       * in it. */
      copy?: { campaign: string; planning: Planning; images: string[] };
    }
  }
}

export {};

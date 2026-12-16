declare global {
  namespace App {
    interface PageState {
      /** For the New campaign page: the devices to start it with. */
      devices?: string[];
    }
  }
}

export {};

// The UI runs only in the browser, as the embedded build does. A server
// render under `vite dev` could not read the login, which the tab keeps.
export const ssr = false;

/// <reference types="vite/client" />
declare module '*.svg' {
  const src: string;
  export default src;
}

/** Finwise version from package.json, set at build time. */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** Google OAuth client ID for Drive sign-in (set as a GitHub repository variable for releases). */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}

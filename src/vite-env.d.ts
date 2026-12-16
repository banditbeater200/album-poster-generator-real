/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `pbkdf2$<iterations>$<saltHex>$<hashHex>`, set at build time; empty = no password gate */
  readonly VITE_PASSWORD_HASH?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

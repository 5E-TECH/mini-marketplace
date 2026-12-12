/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API manzili, masalan https://api.tarvuz.uz (oxiridagi / shart emas) */
  readonly VITE_API_URL?: string;
  /** Saytning ochiq manzili — «Saytda ko'rish» havolalari uchun */
  readonly VITE_SITE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

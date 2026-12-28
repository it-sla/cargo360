/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string
  readonly VITE_DEV_ADMIN_USERNAME?: string
  readonly VITE_DEV_ADMIN_PASSWORD?: string
  readonly VITE_DEV_STAFF_USERNAME?: string
  readonly VITE_DEV_STAFF_PASSWORD?: string
  readonly VITE_DEV_VIEWER_USERNAME?: string
  readonly VITE_DEV_VIEWER_PASSWORD?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

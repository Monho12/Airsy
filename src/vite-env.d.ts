/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Backend API-ийн хаяг (D105). Байхгүй бол хуудасны өөрийн хаяг (monolith, D132). */
  readonly VITE_API_URL?: string;
  /** Харуулах барилгын тоон id (D107), анхдагч 1 */
  readonly VITE_BUILDING_ID?: string;
}

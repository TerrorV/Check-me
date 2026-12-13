/** Origin of the Checkme API without a trailing slash. Empty means the page's own origin. */
export const apiBase: string = (import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '');

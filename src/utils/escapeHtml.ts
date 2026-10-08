/**
 * HTML escaping for the prerendered fallback documents.
 *
 * Shared by the Vite build (`vite.config.ts`) and the static snapshot builder
 * so every string that reaches the crawler-readable HTML goes through exactly
 * one implementation — a second copy is a second chance to miss a character.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

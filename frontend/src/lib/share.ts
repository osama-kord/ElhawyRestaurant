/** Public link to a dish; opening it lands on the menu with that dish open. */
export const dishUrl = (slug: string, origin = window.location.origin) => `${origin}/menu/${encodeURIComponent(slug)}`;

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/** Native share sheet on phones (WhatsApp, Messenger…), clipboard copy elsewhere. */
export async function shareLink(data: { title: string; text: string; url: string }): Promise<ShareResult> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share(data);
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(data.url);
    return 'copied';
  } catch {
    return 'failed';
  }
}

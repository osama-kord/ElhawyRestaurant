import { useEffect } from 'react';
import { useSettings } from './useApi';

const setMeta = (attribute: 'name' | 'property', key: string, value: string) => {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attribute, key);
    document.head.appendChild(tag);
  }
  tag.content = value;
};

/** Tab title for a page, matching what the server renders on first load ("<page> | <name>"). */
export const documentTitle = (page: string | undefined, name: string) =>
  page ? `${page} | ${name}` : `${name} | مشويات على الفحم — اطلب أونلاين`;

/**
 * Keeps the tab title (and description when given) right while navigating inside the app.
 * The first page load already gets full SEO/share tags from the server.
 */
export function useDocumentMeta(page: string | undefined, description?: string) {
  const { data: settings } = useSettings();
  const title = documentTitle(page, settings.name);
  useEffect(() => {
    document.title = title;
    setMeta('property', 'og:title', title);
    if (description) {
      setMeta('name', 'description', description);
      setMeta('property', 'og:description', description);
    }
  }, [title, description]);
}

import { router } from 'expo-router';
import { api } from '@/lib/api';
import { Page } from '@/lib/page';
import { tourDone } from '@/lib/tour';
import { importedPage } from '@/lib/vibecode';
import { useStore } from '@/store';

type Tool = { id: string; name: string; html: string };

/**
 * 받기 / 열기 for a 마켓 tool, App Store style: 받기 puts your own blank copy on your home (the
 * maker's data never comes along) and the button turns into 열기.
 */
export function useTake() {
  const { pages, loggedIn, guest, enterGuest, savePage } = useStore();
  const mine = (id: string): Page | undefined => pages.find((p) => p.from === id);
  const take = (t: Tool) => {
    const have = mine(t.id);
    if (have) return have;
    const page = importedPage(t.html, t.name);
    page.from = t.id;
    // tools that report a number (seyo.widget) start as a small widget, the rest as an icon
    page.widget = /seyo\.widget\s*\(/.test(t.html) ? { size: 'small', templates: ['bigNumber'] } : { size: 'icon', templates: ['fallback'] };
    api.taken(t.id).catch(() => {});
    tourDone('get');
    if (!loggedIn && !guest) enterGuest(page);
    else savePage(page);
    return page;
  };
  const open = (p: Page) => router.push({ pathname: '/page/[id]', params: { id: p.id } });
  return { mine, take, open };
}

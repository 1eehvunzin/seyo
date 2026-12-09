import { persisted } from '@/lib/persisted';
import { uid } from '@/lib/page';

/** a photo stuck on the home screen (꾸미기) */
export type HomePhoto = { id: string; uri: string; size: 'small' | 'large'; screen: number };
/** 'star' = seyo's dotted star, 'plain' = white, otherwise a photo (data URL) */
export type Wallpaper = 'star' | 'plain' | string;

type Decor = { photos: HomePhoto[]; wallpaper: Wallpaper };

/** Home decoration lives on this device: photos and the wallpaper. */
export const decor = persisted<Decor>('seyo.home.v1', { photos: [], wallpaper: 'star' });

export const addPhoto = (uri: string, screen: number) => decor.set((d) => ({ ...d, photos: [...d.photos, { id: uid('photo'), uri, size: 'small', screen }] }));
export const patchPhoto = (id: string, patch: Partial<HomePhoto>) => decor.set((d) => ({ ...d, photos: d.photos.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
export const removePhoto = (id: string) => decor.set((d) => ({ ...d, photos: d.photos.filter((p) => p.id !== id) }));
export const setWallpaper = (w: Wallpaper) => decor.set((d) => ({ ...d, wallpaper: w }));

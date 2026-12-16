import type { SpriteSet } from '@/lib/model';

// the key store.ts saves the header's B/W or X/Y choice under, read here so the sprites don't wait for the store
const SPRITE_KEY = 'kingdra.sprites';

let chosen: SpriteSet | undefined; // what the header last picked on this page
const listeners = new Set<() => void>();

export const readSpriteSet = (): SpriteSet => {
	if (chosen) return chosen;
	try {
		return localStorage.getItem(SPRITE_KEY) === 'xy' ? 'xy' : 'bw';
	} catch {
		return 'bw';
	}
};

export const chooseSpriteSet = (spriteSet: SpriteSet | undefined) => {
	chosen = spriteSet;
	listeners.forEach((listener) => listener());
};

export const subscribeSpriteSet = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

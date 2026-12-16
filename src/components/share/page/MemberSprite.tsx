'use client';

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { SpriteSet } from '@/lib/model';

// the key store.ts saves the header's B/W or X/Y choice under, read here because importing the store loads the whole dex
const SPRITE_KEY = 'kingdra.sprites';

const readSpriteSet = (): SpriteSet => {
	try {
		return localStorage.getItem(SPRITE_KEY) === 'xy' ? 'xy' : 'bw';
	} catch {
		return 'bw';
	}
};

const subscribe = (onChange: () => void) => {
	window.addEventListener('storage', onChange);
	return () => window.removeEventListener('storage', onChange);
};

interface MemberSpriteProps {
	/** Art to try in order, for each sprite choice. */
	sources: Record<SpriteSet, string[]>;
	className?: string;
}

const MemberSprite = ({ sources, className = '' }: MemberSpriteProps) => {
	const spriteSet = useSyncExternalStore<SpriteSet>(
		subscribe,
		readSpriteSet,
		() => 'bw'
	);
	const [failed, setFailed] = useState<string[]>([]);
	const ref = useRef<HTMLImageElement>(null);
	const src = sources[spriteSet].find((source) => !failed.includes(source));
	const fail = () => src && setFailed((list) => [...list, src]);

	// an image in the server's HTML can fail before React attaches onError
	useLayoutEffect(() => {
		const image = ref.current;
		if (src && image?.complete && image.naturalWidth === 0 && image.currentSrc)
			setFailed((list) => (list.includes(src) ? list : [...list, src]));
	}, [src]);

	if (!src) return <span className={className} />;
	return (
		// eslint-disable-next-line @next/next/no-img-element
		<img
			key={src}
			ref={ref}
			src={src}
			alt=''
			decoding='async'
			onError={fail}
			className={`pixelated object-contain ${className}`}
		/>
	);
};

export default MemberSprite;

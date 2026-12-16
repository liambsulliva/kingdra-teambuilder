'use client';

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { SpriteSet } from '@/lib/model';
import { readSpriteSet, subscribeSpriteSet } from './spriteChoice';

interface MemberSpriteProps {
	/** Art to try in order, for each sprite choice. */
	sources: Record<SpriteSet, string[]>;
	className?: string;
}

const MemberSprite = ({ sources, className = '' }: MemberSpriteProps) => {
	const spriteSet = useSyncExternalStore<SpriteSet>(
		subscribeSpriteSet,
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

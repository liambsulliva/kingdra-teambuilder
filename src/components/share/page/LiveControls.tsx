'use client';

import { useEffect } from 'react';
import { DraftSetupDialog } from '@/components/draft/DraftDialogs';
import { Toasts } from '@/components/shell/Dialogs';
import { HeaderControls } from '@/components/shell/Header';
import { Persistence, useIsMobile } from '@/lib/hooks';
import { useStore } from '@/lib/store';
import { chooseSpriteSet } from './spriteChoice';

//* the app's own header controls, with the visitor's library loaded behind them
const LiveControls = () => {
	const hydrated = useStore((s) => s.hydrated);
	const spriteSet = useStore((s) => s.spriteSet);
	const isMobile = useIsMobile();
	useEffect(() => {
		chooseSpriteSet(spriteSet);
		return () => chooseSpriteSet(undefined);
	}, [spriteSet]);
	return (
		<>
			<Persistence />
			{hydrated && <HeaderControls tooltip={isMobile ? 'none' : undefined} />}
			<DraftSetupDialog />
			<Toasts />
		</>
	);
};

export default LiveControls;

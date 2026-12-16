'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/controls';

type CopyState = 'idle' | 'copied' | 'failed';

const LABELS: Record<CopyState, string> = {
	idle: 'Copy Showdown text',
	copied: 'Copied',
	failed: "Couldn't copy",
};

interface CopyTeamButtonProps {
	text: string;
	className?: string;
}

const CopyTeamButton = ({ text, className = '' }: CopyTeamButtonProps) => {
	const [state, setState] = useState<CopyState>('idle');
	useEffect(() => {
		if (state === 'idle') return;
		const timer = setTimeout(() => setState('idle'), 2000);
		return () => clearTimeout(timer);
	}, [state]);
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(text);
			setState('copied');
		} catch {
			setState('failed');
		}
	};
	return (
		<>
			<Button
				icon={state === 'copied' ? 'check' : 'export'}
				onClick={copy}
				className={className}
			>
				{/* every label shares one cell, so the button keeps its width */}
				<span className='grid'>
					{Object.values(LABELS).map((label) => (
						<span
							key={label}
							aria-hidden={label !== LABELS[state]}
							className={`col-start-1 row-start-1 ${label === LABELS[state] ? '' : 'invisible'}`}
						>
							{label}
						</span>
					))}
				</span>
			</Button>
			<span role='status' className='sr-only'>
				{state === 'idle' ? '' : LABELS[state]}
			</span>
		</>
	);
};

export default CopyTeamButton;

'use client';

import { balance, captainsOn } from '@/lib/draft/draft';
import { useDraft } from '@/lib/store';

/** Points, picks and Tera Points left. Over a limit turns red and says which, and how to fit. */
export function DraftBalance({ className = '' }: { className?: string }) {
	const draft = useDraft()!;
	const b = balance(draft);
	// Captains are priced in Tera Points, so the Tera figures show whenever captains are in play.
	const teraOn = captainsOn(draft);
	const stat = (left: number, total: number, unit: string) => (
		<span className={`whitespace-nowrap tabular-nums ${left < 0 ? 'text-danger' : ''}`}>
			<span className='font-semibold'>{left}</span>
			<span className='text-muted'>
				{' '}
				of {total} {unit} left
			</span>
		</span>
	);
	const over = [b.pointsLeft < 0 && 'points', b.picksLeft < 0 && 'picks', teraOn && b.teraLeft < 0 && 'Tera Points'].filter(Boolean);
	return (
		<span className={`inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${className}`}>
			{stat(b.pointsLeft, draft.settings.points, 'pts')}
			{stat(b.picksLeft, draft.settings.picks, 'picks')}
			{teraOn && stat(b.teraLeft, draft.settings.teraPoints, 'Tera Points')}
			{over.length > 0 && <span className='font-medium text-danger'>Over the {over.join(' and ')}. Release a pick to fit.</span>}
		</span>
	);
}

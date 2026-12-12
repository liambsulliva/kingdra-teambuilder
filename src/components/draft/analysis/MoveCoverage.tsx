'use client';

import { learnersOf, type SidePick } from '@/lib/draft/analysis';
import type { Team } from '@/lib/model';
import { SUPPORT } from '@/lib/support';
import { PickIcons } from './PickIcons';
import { useLearners } from './useLearners';

/** Which picks can learn each support move. With `versus`, the move sits between the two sides. */
export const MoveCoverage = ({ team, picks, versus }: { team: Team; picks: SidePick[]; versus?: SidePick[] }) => {
	const learners = useLearners(team, versus ? [...picks, ...versus] : picks);
	if (!learners) return <p className='text-base text-muted'>Reading learnsets</p>;
	if (learners === 'failed') return <p className='text-base text-danger'>Kingdra couldn&apos;t load the learnsets, so reload the page to try again.</p>;
	return (
		<div className={`gap-x-8 ${versus ? 'max-w-[920px] [column-width:420px]' : 'max-w-[1000px] [column-width:260px]'}`}>
			{SUPPORT.map(({ name, moves }) => (
				<section key={name} className='mb-3 break-inside-avoid'>
					<h3 className='text-xs font-semibold text-muted'>{name}</h3>
					<ul aria-label={name}>
						{moves.map((move) => (
							<li key={move} className='flex min-h-[25px] items-center gap-2 border-b border-line'>
								{versus && <PickIcons picks={learnersOf(learners, picks, move)} isEnd />}
								<span className={`w-[92px] shrink-0 text-sm font-medium ${versus ? 'text-center' : ''}`}>{move}</span>
								<PickIcons picks={learnersOf(learners, versus ?? picks, move)} />
							</li>
						))}
					</ul>
				</section>
			))}
		</div>
	);
};

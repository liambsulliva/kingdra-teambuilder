'use client';

import { useState } from 'react';
import { Select } from '@/components/ui/controls';
import { statLadder, statRows, STAT_KEYS, type Side, type StatKey } from '@/lib/draft/analysis';
import type { Team } from '@/lib/model';
import { PickIcons } from './PickIcons';
import { SideNames } from './SideNames';
import { statLabel } from './StatTable';

/** Both sides in one order by a base stat, speed first, so it shows who outruns whom. */
export const StatLadder = ({ team, left, right }: { team: Team; left: Side; right: Side }) => {
	const [stat, setStat] = useState<StatKey>('spe');
	const rungs = statLadder(statRows(team, left.picks), statRows(team, right.picks), stat);
	return (
		<div className='flex flex-col gap-2'>
			<div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
				<Select label='Rank by' value={stat} options={STAT_KEYS.map((key) => ({ value: key, label: statLabel(key) }))} onChange={(value) => setStat(value as StatKey)} />
				<SideNames left={left} right={right} />
			</div>
			<ol aria-label={`Ranked by ${statLabel(stat)}`} className='max-w-[900px] gap-x-8 [column-width:260px]'>
				{rungs.map((rung) => (
					<li key={rung.value} className='flex min-h-7 break-inside-avoid items-center gap-2 border-b border-line'>
						<Rung side={left} picks={rung.left} isEnd />
						<span className='w-9 shrink-0 text-center text-sm font-semibold tabular-nums'>{rung.value}</span>
						<Rung side={right} picks={rung.right} />
					</li>
				))}
			</ol>
		</div>
	);
};

const Rung = ({ side, picks, isEnd }: { side: Side; picks: Side['picks']; isEnd?: boolean }) => (
	<span className={`flex min-w-0 flex-1 items-center gap-1 ${isEnd ? 'flex-row-reverse' : ''}`} title={picks.length ? side.name : undefined}>
		{picks.length > 0 && <span className='sr-only'>{side.name}</span>}
		{picks.length === 1 ? (
			<>
				<span className='shrink-0'>
					<PickIcons picks={picks} />
				</span>
				<span aria-hidden className='truncate text-xs'>
					{picks[0].species}
				</span>
			</>
		) : (
			picks.length > 1 && <PickIcons picks={picks} isEnd={isEnd} />
		)}
	</span>
);

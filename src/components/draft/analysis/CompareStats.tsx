'use client';

import { averageStats, statRows, STAT_KEYS, totalPoints, type Side } from '@/lib/draft/analysis';
import type { Team } from '@/lib/model';
import { statLabel } from './StatTable';

interface CompareRow {
	label: string;
	values: [number, number];
	/** The value that fills a bar. */
	max: number;
	/** Off for figures where more isn't better. */
	hasWinner: boolean;
}

const Bar = ({ value, max, isAhead, isLeft }: { value: number; max: number; isAhead: boolean; isLeft: boolean }) => (
	<span aria-hidden className={`flex h-2 flex-1 overflow-hidden rounded-full bg-track ${isLeft ? 'justify-end' : ''}`}>
		<span className={`rounded-full ${isAhead ? 'bg-accent' : 'bg-line-strong'}`} style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
	</span>
);

/** Two sides' average base stats back to back, the higher one in blue. */
export const CompareStats = ({ team, left, right }: { team: Team; left: Side; right: Side }) => {
	const [a, b] = [left, right].map((side) => averageStats(statRows(team, side.picks)));
	const spent = [totalPoints(left.picks), totalPoints(right.picks)] as [number, number];
	const picks = [left.picks.length, right.picks.length] as [number, number];
	const rows: CompareRow[] = [
		...STAT_KEYS.map((stat): CompareRow => ({ label: statLabel(stat), values: [a[stat], b[stat]], max: stat === 'bst' ? 720 : 150, hasWinner: true })),
		{ label: 'Points', values: spent, max: Math.max(...spent, 1), hasWinner: false },
		{ label: 'Picks', values: picks, max: Math.max(...picks), hasWinner: false },
	];
	return (
		<table aria-label='Average base stats compared' className='w-full max-w-[640px] table-fixed text-sm tabular-nums'>
			<thead>
				<tr className='text-xs'>
					<th scope='col' className='truncate pb-1 text-left font-semibold'>
						{left.name}
					</th>
					<td className='w-14' />
					<th scope='col' className='truncate pb-1 text-right font-semibold'>
						{right.name}
					</th>
				</tr>
			</thead>
			<tbody>
				{rows.map(({ label, values: [x, y], max, hasWinner }) => (
					<tr key={label} className='border-t border-line'>
						<td className='h-7'>
							<span className='flex items-center gap-2'>
								<Figure value={x} lead={x - y} hasWinner={hasWinner} />
								<Bar value={x} max={max} isAhead={hasWinner && x > y} isLeft />
							</span>
						</td>
						<th scope='row' className='text-center text-xs font-medium text-muted'>
							{label}
						</th>
						<td>
							<span className='flex items-center gap-2'>
								<Bar value={y} max={max} isAhead={hasWinner && y > x} isLeft={false} />
								<Figure value={y} lead={y - x} hasWinner={hasWinner} isEnd />
							</span>
						</td>
					</tr>
				))}
			</tbody>
		</table>
	);
};

/** A value, with how far it leads when it is the higher one. */
const Figure = ({ value, lead, hasWinner, isEnd = false }: { value: number; lead: number; hasWinner: boolean; isEnd?: boolean }) => {
	const gap = hasWinner && lead > 0 ? <span className='text-2xs text-accent'>+{lead}</span> : null;
	return (
		<span className={`flex w-14 shrink-0 items-baseline gap-1 ${isEnd ? 'justify-end' : ''} ${gap ? 'font-semibold' : ''}`}>
			{isEnd && gap}
			{value}
			{!isEnd && gap}
		</span>
	);
};

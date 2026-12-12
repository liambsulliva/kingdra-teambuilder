'use client';

import { useState } from 'react';
import { PokemonIcon } from '@/components/pokemon/PokemonIcon';
import { Icon } from '@/components/ui/Icon';
import { averageStats, sortByStat, statRows, STAT_KEYS, type SidePick, type StatKey } from '@/lib/draft/analysis';
import { STAT_LABELS, type Team } from '@/lib/model';

export const statLabel = (stat: StatKey) => (stat === 'bst' ? 'BST' : STAT_LABELS[stat]);

/** Base stats, fastest first. A column header sorts by that stat, and a second click turns the order around. */
export const StatTable = ({ team, picks }: { team: Team; picks: SidePick[] }) => {
	const [sort, setSort] = useState<{ stat: StatKey; isAscending: boolean }>({ stat: 'spe', isAscending: false });
	const unsorted = statRows(team, picks);
	const rows = sortByStat(unsorted, sort.stat, sort.isAscending);
	const average = averageStats(unsorted);
	const tint = (stat: StatKey) => (stat === sort.stat ? 'bg-accent-soft font-semibold' : '');
	return (
		<table aria-label='Base stats' className='w-full max-w-[720px] table-fixed border-collapse text-xs tabular-nums'>
			<thead>
				<tr>
					<th scope='col' className='w-[30%] text-left font-medium text-muted'>
						Pokémon
					</th>
					{STAT_KEYS.map((stat) => {
						const isSorted = stat === sort.stat;
						return (
							<th key={stat} scope='col' aria-sort={isSorted ? (sort.isAscending ? 'ascending' : 'descending') : 'none'} className={tint(stat)}>
								<button
									type='button'
									title={`Sort by ${statLabel(stat)}`}
									onClick={() => setSort({ stat, isAscending: isSorted && !sort.isAscending })}
									className={`relative inline-flex h-10 w-full items-center justify-center pb-4 ${isSorted ? 'text-accent' : 'font-medium text-muted hover:text-fg'}`}
								>
									{statLabel(stat)}
									{isSorted && <Icon name={sort.isAscending ? 'chevron-up' : 'chevron-down'} size={10} className='absolute bottom-1' />}
								</button>
							</th>
						);
					})}
				</tr>
			</thead>
			<tbody>
				{rows.map(({ pick, stats }) => (
					<tr key={pick.key} className='border-t border-line'>
						<th scope='row' className='h-7 text-left'>
							<span className='flex items-center gap-1.5' title={pick.species}>
								<PokemonIcon species={pick.species} size={24} />
								{/* a phone leaves room for the icon only, which names the species on hover */}
								<span className='truncate font-semibold max-[400px]:sr-only'>{pick.species}</span>
							</span>
						</th>
						{STAT_KEYS.map((stat) => (
							<td key={stat} className={`text-center ${tint(stat)}`}>
								{stats[stat]}
							</td>
						))}
					</tr>
				))}
			</tbody>
			<tfoot>
				<tr className='border-t border-line-strong font-semibold'>
					<th scope='row' className='h-7 text-left'>
						Average
					</th>
					{STAT_KEYS.map((stat) => (
						<td key={stat} className={`text-center ${tint(stat)}`}>
							{average[stat]}
						</td>
					))}
				</tr>
			</tfoot>
		</table>
	);
};

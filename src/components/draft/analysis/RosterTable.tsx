'use client';

import { PokemonIcon } from '@/components/pokemon/PokemonIcon';
import { TypeBadge } from '@/components/ui/TypeBadge';
import { abilitiesOf, typesOf, type SidePick } from '@/lib/draft/analysis';
import type { Team } from '@/lib/model';
import { pts } from '../DraftBoard';

/** Every pick with its types, abilities, and price. Runs to two or three columns where there is room. */
export const RosterTable = ({ team, picks }: { team: Team; picks: SidePick[] }) => {
	return (
		<ul className='grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),340px))] gap-x-6'>
			{picks.map(({ key, species, points }) => (
				<li key={key} className='flex h-11 min-w-0 items-center gap-2 border-b border-line'>
					<PokemonIcon species={species} />
					<div className='flex min-w-0 flex-1 flex-col'>
						<span className='truncate text-base font-semibold leading-5'>{species}</span>
						<span className='truncate text-2xs text-muted' title={abilitiesOf(team, species).join(', ')}>
							{abilitiesOf(team, species).join(', ')}
						</span>
					</div>
					<span className='flex shrink-0 gap-1'>
						{typesOf(team, species).map((type) => (
							<TypeBadge key={type} type={type} small />
						))}
					</span>
					<span className='w-12 shrink-0 text-right text-xs tabular-nums'>{points === undefined ? 'Unlisted' : pts(points)}</span>
				</li>
			))}
		</ul>
	);
};

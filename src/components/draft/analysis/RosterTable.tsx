'use client';

import { useDraggable } from '@dnd-kit/core';
import { PokemonIcon } from '@/components/pokemon/PokemonIcon';
import { TypeBadge } from '@/components/ui/TypeBadge';
import { abilitiesOf, typesOf, type SidePick } from '@/lib/draft/analysis';
import { takenBy } from '@/lib/draft/draft';
import type { Team } from '@/lib/model';
import { useDraft } from '@/lib/store';
import { pts } from '../DraftBoard';
import { rosterDrag } from '../Roster';

interface RowProps {
	team: Team;
	pick: SidePick;
	/** Your own roster: rows drag onto the party, and out to release the pick. */
	isRoster: boolean;
}

const PickRow = ({ team, pick, isRoster }: RowProps) => {
	const draft = useDraft();
	const { key, species, points } = pick;
	const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
		id: `rostertab:${key}`,
		data: rosterDrag({ uid: key, species }),
		// a pick another coach took on the sheet can't go on a team, as in the roster row
		disabled: !isRoster || !draft || takenBy(draft).has(species),
	});
	const abilities = abilitiesOf(team, species).join(', ');
	return (
		<li
			ref={setNodeRef}
			{...(isRoster ? { ...listeners, ...attributes, 'aria-roledescription': 'draggable pick', 'aria-label': species } : {})}
			className={`flex h-11 min-w-0 items-center gap-2 border-b border-line ${isRoster ? 'drag-source' : ''} ${isDragging ? 'opacity-30' : ''}`}
		>
			<PokemonIcon species={species} />
			<div className='flex min-w-0 flex-1 flex-col'>
				<span className='truncate text-base font-semibold leading-5'>{species}</span>
				<span className='truncate text-2xs text-muted' title={abilities}>
					{abilities}
				</span>
			</div>
			<span className='flex shrink-0 gap-1'>
				{typesOf(team, species).map((type) => (
					<TypeBadge key={type} type={type} small />
				))}
			</span>
			<span className='w-12 shrink-0 text-right text-xs tabular-nums'>{points === undefined ? 'Unlisted' : pts(points)}</span>
		</li>
	);
};

/** Every pick with its types, abilities, and price. Runs to two or three columns where there is room. */
export const RosterTable = ({ team, picks, isRoster = false }: { team: Team; picks: SidePick[]; isRoster?: boolean }) => {
	return (
		<ul className='grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),340px))] gap-x-6'>
			{picks.map((pick) => (
				<PickRow key={pick.key} team={team} pick={pick} isRoster={isRoster} />
			))}
		</ul>
	);
};

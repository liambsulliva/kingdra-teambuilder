'use client';

import { useDraggable } from '@dnd-kit/core';
import { Icon } from '@/components/ui/Icon';
import { IconButton } from '@/components/ui/IconButton';
import { PokemonIcon } from '@/components/pokemon/PokemonIcon';
import { addAndLand } from '@/components/motion/choreography';
import { TYPES } from '@/lib/dex';
import { captainsOn, costOf, priceOf, takenBy, teamSpecies } from '@/lib/draft/draft';
import type { Draft, RosterEntry } from '@/lib/draft/types';
import { useDraft, useOpenTeam, useStore } from '@/lib/store';
import { pts } from './DraftBoard';

const TERA_TYPES = [...TYPES, 'Stellar'];

/** What is wrong with a pick against the current sheet, or null. The pick stays until the user releases it. */
function pickProblem(draft: Draft, entry: RosterEntry, taken: Map<string, string>) {
	const coach = taken.get(entry.species);
	if (coach) return `${coach} drafted ${entry.species} on the sheet`;
	if (draft.league.banned.includes(entry.species)) return `${entry.species} is now banned`;
	if (!priceOf(draft.league, entry.species)) return `${entry.species} is no longer on the board`;
	return null;
}

/** One pick: click or drag it onto the party. Its points line carries the captain's Tera type, and the captain and release controls sit beside it. */
function RosterChip({ entry, draft, taken }: { entry: RosterEntry; draft: Draft; taken: Map<string, string> }) {
	const team = useOpenTeam();
	const addMember = useStore((s) => s.addMember);
	const releasePick = useStore((s) => s.releasePick);
	const setCaptain = useStore((s) => s.setCaptain);
	const setCaptainType = useStore((s) => s.setCaptainType);
	const name = teamSpecies(entry.species);
	const onTeam = team.members.some((m) => m.species === name);
	const unassignable = taken.has(entry.species);
	const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
		id: `roster:${entry.uid}`,
		data: { kind: 'candidate', species: name },
		disabled: unassignable,
	});
	const problem = pickProblem(draft, entry, taken);
	const captains = captainsOn(draft);
	return (
		<li className={`relative flex w-[14.5rem] shrink-0 items-stretch rounded-lg border ${problem ? 'border-danger' : onTeam ? 'border-accent bg-accent-soft' : 'border-line hover:border-line-strong'}`} title={problem ?? undefined}>
			{/* One target over the whole chip: a click adds the pick to the team, and a drag picks it up. */}
			<div
				ref={setNodeRef}
				{...listeners}
				{...attributes}
				aria-disabled={unassignable || undefined}
				onClick={() => addAndLand(() => addMember(name))}
				aria-label={`${onTeam ? `${entry.species}, on this team` : `Add ${entry.species} to the team`}${problem ? `. ${problem}` : ''}`}
				className={`drag-source absolute inset-0 cursor-pointer rounded-lg ${isDragging ? 'opacity-30' : ''}`}
			/>
			{/* The text is above the target and lets presses through, except the dropdown, which takes its own. */}
			<div className={`pointer-events-none relative flex min-w-0 flex-1 flex-col justify-center gap-0.5 py-1 pl-2 ${isDragging ? 'opacity-30' : ''}`}>
				<span className='flex items-center gap-1.5 whitespace-nowrap'>
					<PokemonIcon species={entry.species} size={20} />
					<span className='flex items-center gap-1.5 text-base font-semibold leading-4'>
						{entry.species}
						{problem && <Icon name='warning' className='text-danger' />}
					</span>
				</span>
				{/* Under the name, on one line: the points, then the Tera type to their right. The indent is the icon plus its gap. */}
				<span className='flex items-center gap-1.5 whitespace-nowrap pl-[26px] text-2xs leading-4 tabular-nums text-muted'>
					{pts(costOf(draft.league, entry))}
					{entry.captain && (
						<span className='pointer-events-auto relative inline-flex'>
							<select
								aria-label={`Tera type for ${entry.species}`}
								value={entry.teraType}
								onChange={(e) => setCaptainType(entry.uid, e.target.value)}
								className='h-5 max-w-[7rem] appearance-none rounded border border-line bg-bg py-0 pl-1.5 pr-5 text-2xs font-medium text-fg hover:bg-hover'
							>
								<option value=''>Tera type</option>
								{TERA_TYPES.map((t) => (
									<option key={t} value={t}>
										{t}
									</option>
								))}
							</select>
							<Icon name='chevron-down' size={12} className='pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-muted' />
						</span>
					)}
				</span>
			</div>
			{/* The crown and release sit above the target, so a press on either never reaches it. */}
			<span className='relative z-10 flex shrink-0 items-center gap-1.5 self-center pr-1'>
				{/* A captain stays unmarkable even if the league has no Tera Points left to price it by. */}
				{(captains || entry.captain) && (
					<IconButton size='sm' icon='captain' label={entry.captain ? 'Unmark as Tera Captain' : 'Make Tera Captain'} selected={entry.captain} onClick={() => setCaptain(entry.uid, !entry.captain)} tooltip='above' />
				)}
				<IconButton size='sm' icon='close' label={`Release ${entry.species}`} onClick={() => releasePick(entry.uid)} tooltip='above' />
			</span>
		</li>
	);
}

/** The roster as one scrollable row of picks, above the board's cards. */
export function RosterRow({ className = '' }: { className?: string }) {
	const draft = useDraft()!;
	const taken = takenBy(draft);
	return (
		<ul aria-label='Roster' className={`scrollbar-none flex min-w-0 items-stretch gap-1.5 self-stretch overflow-x-auto overflow-y-hidden my-2 ${className}`}>
			{draft.roster.map((entry) => (
				<RosterChip key={entry.uid} entry={entry} draft={draft} taken={taken} />
			))}
			{!draft.roster.length && <li className='flex h-11 items-center text-base text-muted'>Your roster is empty. Click a card below to draft it.</li>}
		</ul>
	);
}

'use client';

import { useDroppable } from '@dnd-kit/core';
import { formatLabel } from '@/lib/dex';
import { accepts, type DragData } from '@/lib/drag';
import { MAX_TEAM_SIZE, type Team } from '@/lib/model';
import { useOpenTeam, useSelectedMember, useStore } from '@/lib/store';
import { ExpandedCard } from './ExpandedCard';
import { PartyRow } from './PartyRow';
import { DraftAnalysis, TeamTabs } from '@/components/draft/DraftAnalysis';
import { TeamAnalysis } from '@/components/inspector/TeamAnalysis';
import { IconButton } from '@/components/ui/IconButton';
import { useIsMobile } from '@/lib/hooks';

/** `empty` adds to the empty state (mobile: starter suggestions). */
export function Workspace({ empty }: { empty?: React.ReactNode } = {}) {
	const team = useOpenTeam();
	const member = useSelectedMember();
	const boxOpen = useStore((s) => s.boxOpen);
	const draftMode = useStore((s) => s.draftMode);
	const draftView = useStore((s) => s.draftView);
	const mobile = useIsMobile();
	const isAnalysis = useStore((s) => s.teamAnalysis && !s.draftMode) && team.members.length > 0;
	const showTeamAnalysis = useStore((s) => s.showTeamAnalysis);
	const teamView = draftMode && draftView !== 'pokemon' ? draftView : null;
	// A Pokémon dropped anywhere on the card goes onto the card: see DragLayer. A team view has no card to drop on.
	const { setNodeRef, isOver, active } = useDroppable({ id: 'card', data: { kind: 'card' }, disabled: !!teamView || isAnalysis });
	const pokemonOver = isOver && !!active && active.data.current?.kind !== 'move' && accepts(active.data.current as DragData, { kind: 'card' });

	return (
		<div className='flex min-h-0 min-w-0 flex-1 flex-col px-4 pb-4 pt-5 md:px-10 md:pb-6 md:pt-6'>
			{/* wider layouts put the team tabs above this column and the side panel */}
			{draftMode && mobile && <TeamTabs className='-mx-4 mb-4 px-4 [mask-image:linear-gradient(to_right,black_calc(100%-32px),transparent)]' />}
			<div
				ref={setNodeRef}
				className={`relative -m-2 min-h-0 flex-1 overflow-y-auto rounded-lg p-2 transition-colors ${pokemonOver ? 'bg-accent-soft' : ''}`}
			>
				{teamView ? (
					<DraftAnalysis view={teamView} />
				) : isAnalysis ? (
					<TeamAnalysis team={team} />
				) : member ? (
					<ExpandedCard key={member.uid} team={team} member={member} />
				) : (
					<EmptyState team={team}>{!team.members.length && empty}</EmptyState>
				)}
			</div>
			{/* While the Box is open the party rides on the drawer instead. */}
			<div className='pt-6'>
				{boxOpen ? (
					<div className='h-14' />
				) : (
					<div className='flex items-start gap-3'>
						<PartyRow />
						{/* Draft Mode has its own team tabs */}
						{!draftMode && team.members.length > 0 && <IconButton icon='team' label='Team analysis' selected={isAnalysis} onClick={() => showTeamAnalysis(!isAnalysis)} />}
					</div>
				)}
			</div>
		</div>
	);
}

function EmptyState({ team, children }: { team: Team; children?: React.ReactNode }) {
	const mobile = useIsMobile();
	const issues = useStore((s) => s.validation[team.id]?.count ?? 0);
	const draftMode = useStore((s) => s.draftMode);
	return (
		<div className='flex flex-col gap-2'>
			<h2 className='font-head text-[32px] font-semibold leading-9 tracking-[-0.02em]'>{team.name}</h2>
			<p className='text-base text-muted'>
				{formatLabel(team)} - {team.members.length}/{MAX_TEAM_SIZE}
				{team.mode === 'competitive' && (issues ? <> - <span className='text-danger'>{issues} {issues === 1 ? 'Issue' : 'Issues'}</span></> : ' - No Issues')}
			</p>
			<p className='max-w-[360px] text-base text-muted'>
				{draftMode
					? team.members.length
						? 'Pick a party member to put it on the card. Drag a pick from your roster onto the party to add it.'
						: `Draft Pokémon from the board, then drag a pick from your roster onto the party, or ${mobile ? 'tap' : 'click'} one to add it.`
					: team.members.length
						? 'Pick a party member to put it on the card. Drag a suggestion onto the party to add it.'
						: `Drag a suggestion onto the party, or ${mobile ? 'tap' : 'click'} one to add it.`}
			</p>
			{children}
		</div>
	);
}

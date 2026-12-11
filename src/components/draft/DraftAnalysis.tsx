'use client';

import { useMemo } from 'react';
import { Select, Tab } from '@/components/ui/controls';
import { ROSTER_SIDE, sidesOf, totalPoints, type Side } from '@/lib/draft/analysis';
import { formatLabel } from '@/lib/dex';
import { MAX_TEAM_SIZE } from '@/lib/model';
import { useDraft, useOpenTeam, useStore, type DraftView } from '@/lib/store';
import { pts } from './DraftBoard';
import { CompareView } from './analysis/CompareView';
import { MatchupGrid } from './analysis/MatchupGrid';
import { MoveCoverage } from './analysis/MoveCoverage';
import { RosterTable } from './analysis/RosterTable';
import { StatTable } from './analysis/StatTable';

const VIEWS: [DraftView, string][] = [
	['card', 'Card'],
	['roster', 'Roster'],
	['matchups', 'Matchups'],
	['stats', 'Stats'],
	['moves', 'Moves'],
	['compare', 'Compare'],
];

export function DraftTabs() {
	const view = useStore((s) => s.draftView);
	const setDraftView = useStore((s) => s.setDraftView);
	return (
		<div role='tablist' aria-label='Draft views' className='scrollbar-none flex shrink-0 gap-4 overflow-x-auto pb-4'>
			{VIEWS.map(([id, label]) => (
				<Tab key={id} selected={view === id} onClick={() => setDraftView({ draftView: id })}>
					{label}
				</Tab>
			))}
		</div>
	);
}

function SideSelect({ label, sides, value, onChange }: { label: string; sides: Side[]; value: string; onChange: (id: string) => void }) {
	return (
		<Select
			label={label}
			className='min-w-0 max-w-[14rem]'
			value={value}
			options={sides.map((side) => ({ value: side.id, label: side.name, group: side.group }))}
			onChange={onChange}
		/>
	);
}

/** The league's format and how much of the budget a side has used. */
function SideSummary({ side }: { side: Side }) {
	const { settings } = useDraft()!;
	const format = formatLabel(useOpenTeam());
	const spent = totalPoints(side.picks);
	const left = settings.points - spent;
	const facts =
		side.group === 'Drafts'
			? [`${spent} of ${pts(settings.points)} spent`, `${side.picks.length} of ${settings.picks} picks`]
			: [pts(spent), `${side.picks.length} of ${MAX_TEAM_SIZE} members`];
	return (
		<p className='flex flex-wrap gap-x-3 text-xs tabular-nums text-muted'>
			{side.group === 'Drafts' && <span className={`font-semibold ${left < 0 ? 'text-danger' : 'text-fg'}`}>{pts(left)} left</span>}
			{facts.map((fact) => (
				<span key={fact}>{fact}</span>
			))}
			<span>{format}</span>
		</p>
	);
}

/** The prep views over the card: one side at a time, or two against each other. */
export function DraftAnalysis({ view }: { view: Exclude<DraftView, 'card'> }) {
	const draft = useDraft();
	const team = useOpenTeam();
	const teams = useStore((s) => s.library.teams);
	const sideId = useStore((s) => s.draftSide);
	const versusId = useStore((s) => s.draftVersus);
	const setDraftView = useStore((s) => s.setDraftView);
	const sides = useMemo(() => (draft ? sidesOf(draft, teams) : []), [draft, teams]);
	if (!draft) return null;
	// a sync can drop the coach on screen, so fall back to the roster
	const side = sides.find((s) => s.id === sideId) ?? sides.find((s) => s.id === ROSTER_SIDE)!;
	const rivals = sides.filter((s) => s.id !== side.id);
	const versus = rivals.find((s) => s.id === versusId) ?? rivals[0];
	const isComparing = view === 'compare';
	const props = { team, picks: side.picks };
	return (
		<section aria-label={`${side.name} ${view}`} className='flex flex-col gap-3'>
			<div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
				<SideSelect label='Draft to show' sides={isComparing ? sides.filter((s) => s.id !== versus?.id) : sides} value={side.id} onChange={(draftSide) => setDraftView({ draftSide })} />
				{isComparing && versus && (
					<>
						<span className='text-base text-muted'>vs</span>
						<SideSelect label='Draft to compare with' sides={rivals} value={versus.id} onChange={(draftVersus) => setDraftView({ draftVersus })} />
					</>
				)}
				{!isComparing && <SideSummary side={side} />}
			</div>
			{isComparing ? (
				versus ? (
					<CompareView team={team} left={side} right={versus} />
				) : (
					<p className='text-base text-muted'>No other coach has picks yet, so there&apos;s nothing to compare.</p>
				)
			) : !side.picks.length ? (
				<p className='text-base text-muted'>{side.name} has no picks yet.</p>
			) : (
				{
					roster: <RosterTable {...props} />,
					matchups: <MatchupGrid {...props} />,
					stats: <StatTable {...props} />,
					moves: <MoveCoverage {...props} />,
				}[view]
			)}
		</section>
	);
}

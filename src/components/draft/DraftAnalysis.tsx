'use client';

import { useMemo } from 'react';
import { Legality, TeamCoverage } from '@/components/inspector/AnalysisViews';
import { Select, Tab } from '@/components/ui/controls';
import { ROSTER_SIDE, sidesOf, totalPoints, type Side } from '@/lib/draft/analysis';
import { formatLabel } from '@/lib/dex';
import { suggestions } from '@/lib/draft/draft';
import { MAX_TEAM_SIZE } from '@/lib/model';
import { useDraft, useOpenTeam, useStore, type DraftView } from '@/lib/store';
import { pts } from './DraftBoard';
import { DraftSyncView } from './DraftSyncView';
import { CompareView } from './analysis/CompareView';
import { MatchupGrid } from './analysis/MatchupGrid';
import { MoveCoverage } from './analysis/MoveCoverage';
import { RosterTable } from './analysis/RosterTable';
import { StatTable } from './analysis/StatTable';

const VIEWS: [DraftView, string][] = [
	['pokemon', 'Pokémon'],
	['roster', 'Roster'],
	['types', 'Types'],
	['stats', 'Stats'],
	['moves', 'Moves'],
	['legality', 'Legality'],
	['compare', 'Compare'],
	['sync', 'Sync'],
];

/** The team tabs. Pokémon is the card and side panel, and every other tab is a view of the whole team. */
export function TeamTabs({ className = '' }: { className?: string }) {
	const view = useStore((s) => s.draftView);
	const setDraftView = useStore((s) => s.setDraftView);
	const draft = useDraft();
	const waiting = useMemo(() => (draft ? suggestions(draft).length : 0), [draft]);
	return (
		<div role='tablist' aria-label='Team views' className={`scrollbar-none flex shrink-0 items-center gap-5 overflow-x-auto [&>button]:text-base ${className}`}>
			{VIEWS.map(([id, label]) => (
				<Tab key={id} selected={view === id} onClick={() => setDraftView({ draftView: id })}>
					{label}
					{id === 'sync' && waiting > 0 && <span className='tabular-nums'> {waiting}</span>}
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
	const items = [
		...(side.group === 'Drafts' ? [<span key='left' className={`font-semibold ${left < 0 ? 'text-danger' : 'text-fg'}`}>{pts(left)} left</span>] : []),
		...[...facts, format].map((fact) => <span key={fact}>{fact}</span>),
	];
	return (
		<p className='flex flex-wrap gap-x-1.5 text-xs tabular-nums text-muted'>
			{items.flatMap((item, i) => (i ? [<span key={`dash${i}`} aria-hidden>-</span>, item] : [item]))}
		</p>
	);
}

/** The team views in place of the card: one side at a time, two against each other, or the open team's legality. */
export function DraftAnalysis({ view }: { view: Exclude<DraftView, 'pokemon'> }) {
	const draft = useDraft();
	const team = useOpenTeam();
	const teams = useStore((s) => s.library.teams);
	const sideId = useStore((s) => s.draftSide);
	const versusId = useStore((s) => s.draftVersus);
	const setDraftView = useStore((s) => s.setDraftView);
	const sides = useMemo(() => (draft ? sidesOf(draft, teams) : []), [draft, teams]);
	if (!draft) return null;
	if (view === 'sync')
		return (
			<section aria-label='Draft sync' className='flex max-w-[640px] flex-col'>
				<DraftSyncView />
			</section>
		);
	if (view === 'legality')
		return (
			<section aria-label={`${team.name} legality`} className='flex max-w-[640px] flex-col gap-3 [&>section>div:first-child]:flex-col [&>section>div:first-child]:items-start [&>section>div:first-child]:gap-0.5'>
				<Legality team={team} />
			</section>
		);
	// a sync can drop the coach on screen, so fall back to the roster
	const side = sides.find((s) => s.id === sideId) ?? sides.find((s) => s.id === ROSTER_SIDE)!;
	const rivals = sides.filter((s) => s.id !== side.id);
	const versus = rivals.find((s) => s.id === versusId) ?? rivals[0];
	const isComparing = view === 'compare';
	const props = { team, picks: side.picks };
	const coverage = (
		<section aria-label={`${team.name} coverage`} className='flex min-w-0 max-w-[720px] flex-[1_1_300px] flex-col gap-3'>
			<h3 className='text-md font-semibold'>{team.name}</h3>
			<div className='grid gap-6 [grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]'>
				<TeamCoverage team={team} />
			</div>
		</section>
	);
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
			) : view === 'types' ? (
				// the team's coverage sits beside the grid when both fit, stacking its two charts, and the grid grows to its height
				<div className='flex flex-wrap gap-x-12 gap-y-6'>
					{side.picks.length ? (
						<div className='min-w-0 max-w-[684px] flex-[1_1_576px]'>
							<MatchupGrid {...props} isStretched />
						</div>
					) : (
						<p className='flex-[1_1_100%] text-base text-muted'>{side.name} has no picks yet.</p>
					)}
					{coverage}
				</div>
			) : !side.picks.length ? (
				<p className='text-base text-muted'>{side.name} has no picks yet.</p>
			) : (
				{
					roster: <RosterTable {...props} isRoster={side.id === ROSTER_SIDE} />,
					stats: <StatTable {...props} />,
					moves: <MoveCoverage {...props} />,
				}[view]
			)}
		</section>
	);
}

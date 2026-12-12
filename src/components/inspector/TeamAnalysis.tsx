'use client';

import { MatchupGrid } from '@/components/draft/analysis/MatchupGrid';
import { MoveCoverage } from '@/components/draft/analysis/MoveCoverage';
import { StatTable } from '@/components/draft/analysis/StatTable';
import { Tab } from '@/components/ui/controls';
import { getSpecies } from '@/lib/dex';
import { memberPicks } from '@/lib/draft/analysis';
import type { Team } from '@/lib/model';
import { useStore, type AnalysisView } from '@/lib/store';
import { Legality, TeamCoverage } from './AnalysisViews';

const VIEWS: [AnalysisView, string][] = [
	['types', 'Types'],
	['coverage', 'Coverage'],
	['stats', 'Stats'],
	['moves', 'Moves'],
	['legality', 'Legality'],
];

/** The whole team at once, in place of the card, as Draft Mode's team tabs show it. */
export function TeamAnalysis({ team }: { team: Team }) {
	const view = useStore((s) => s.analysisView);
	const setAnalysisView = useStore((s) => s.setAnalysisView);
	const views =
		team.mode === 'competitive'
			? VIEWS
			: VIEWS.filter(([id]) => id !== 'legality');
	const current = views.some(([id]) => id === view) ? view : 'types';
	const picks = memberPicks({
		members: team.members.filter((m) => getSpecies(team, m.species)),
	});
	const props = { team, picks };

	return (
		<section
			aria-label={`${team.name} analysis`}
			className='flex min-w-0 flex-col gap-4'
		>
			<div
				role='tablist'
				aria-label='Team analysis views'
				className='flex flex-wrap items-center gap-x-5 border-b border-line [&>button]:text-base'
			>
				{views.map(([id, label]) => (
					<Tab
						key={id}
						selected={current === id}
						onClick={() => setAnalysisView(id)}
					>
						{label}
					</Tab>
				))}
			</div>
			{!picks.length ? (
				<p className='text-base text-muted'>No Pokémon yet</p>
			) : current === 'types' ? (
				<div className='min-w-0 max-w-[684px]'>
					<MatchupGrid {...props} />
				</div>
			) : current === 'coverage' ? (
				// the two counts sit side by side where both fit
				<div className='grid max-w-[1000px] gap-x-12 gap-y-6 [grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]'>
					<TeamCoverage team={team} />
				</div>
			) : current === 'stats' ? (
				<StatTable {...props} />
			) : current === 'moves' ? (
				<MoveCoverage {...props} />
			) : (
				<div className='flex max-w-[640px] flex-col'>
					<Legality team={team} />
				</div>
			)}
		</section>
	);
}

'use client';

import { MatchupGrid } from '@/components/draft/analysis/MatchupGrid';
import { MoveCoverage } from '@/components/draft/analysis/MoveCoverage';
import { StatTable } from '@/components/draft/analysis/StatTable';
import { getSpecies } from '@/lib/dex';
import { memberPicks } from '@/lib/draft/analysis';
import type { Team } from '@/lib/model';
import { Legality, TeamCoverage } from './AnalysisViews';

/** The whole team on one page, in place of the card. Sections sit side by side where the width allows, and the card area scrolls them as one. */
export function TeamAnalysis({ team }: { team: Team }) {
	const picks = memberPicks({
		members: team.members.filter((m) => getSpecies(team, m.species)),
	});
	const props = { team, picks };
	if (!picks.length)
		return <p className='text-base text-muted'>No Pokémon yet</p>;
	return (
		<section
			aria-label={`${team.name} analysis`}
			className='flex min-w-0 flex-wrap items-start gap-x-12 gap-y-8'
		>
			<div className='min-w-0 max-w-[684px] flex-[1_1_576px]'>
				<MatchupGrid {...props} />
			</div>
			<div className='flex min-w-0 max-w-[560px] flex-[1_1_320px] flex-col gap-6'>
				<TeamCoverage team={team} />
			</div>
			<div className='min-w-0 max-w-[720px] flex-[1_1_420px]'>
				<StatTable {...props} />
			</div>
			<div className='min-w-0 flex-[1_1_300px]'>
				<MoveCoverage {...props} />
			</div>
			{team.mode === 'competitive' && (
				<div className='flex min-w-0 max-w-[640px] flex-[1_1_300px] flex-col'>
					<Legality team={team} />
				</div>
			)}
		</section>
	);
}

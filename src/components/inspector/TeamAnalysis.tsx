'use client';

import { MatchupGrid } from '@/components/draft/analysis/MatchupGrid';
import { MoveCoverage } from '@/components/draft/analysis/MoveCoverage';
import { StatTable } from '@/components/draft/analysis/StatTable';
import { getSpecies } from '@/lib/dex';
import { memberPicks } from '@/lib/draft/analysis';
import type { Team } from '@/lib/model';
import { Legality, TeamCoverage } from './AnalysisViews';

/** The whole team on one page, in place of the card. The type grid runs the full width, the other sections balance into columns under it, and the card area scrolls them as one. */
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
			className='min-w-0 [column-gap:2rem] [column-width:420px] [&>*]:mb-5 [&>*]:break-inside-avoid'
		>
			<div className='max-w-[684px] [column-span:all]'>
				<MatchupGrid {...props} />
			</div>
			<div className='flex flex-col gap-4 [container-type:inline-size]'>
				<TeamCoverage team={team} />
			</div>
			<StatTable {...props} />
			<MoveCoverage {...props} />
			{team.mode === 'competitive' && (
				<div className='flex flex-col'>
					<Legality team={team} />
				</div>
			)}
		</section>
	);
}

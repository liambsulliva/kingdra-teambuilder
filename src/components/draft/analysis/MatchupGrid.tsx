'use client';

import { PokemonIcon } from '@/components/pokemon/PokemonIcon';
import { effectiveness } from '@/lib/dex';
import { typesOf, typeSummary, type SidePick } from '@/lib/draft/analysis';
import type { Team } from '@/lib/model';
import { TypeGrid, type Tone } from './TypeGrid';
import { summaryRows } from './summaryRows';

const toneOf = (x: number): Tone => (x === 0 ? 'immune' : x >= 4 ? 'worst' : x > 1 ? 'bad' : x <= 0.25 ? 'best' : x < 1 ? 'good' : 'none');
const LABELS: Record<number, string> = { 0: '0', 0.25: '¼', 0.5: '½', 1: '' };

/** What each pick takes from every attacking type, then the side's totals. */
export const MatchupGrid = ({ team, picks }: { team: Team; picks: SidePick[] }) => {
	const rows = picks.map(({ key, species }) => {
		const types = typesOf(team, species);
		return {
			key,
			head: (
				<span title={species}>
					<PokemonIcon species={species} size={24} />
					<span className='sr-only'>{species}</span>
				</span>
			),
			cell: (type: string) => {
				const x = types.length ? effectiveness(team, type, types) : 1;
				return { text: LABELS[x] ?? String(x), tone: toneOf(x), title: `${species} takes ${x}× from ${type}` };
			},
		};
	});
	return (
		<TypeGrid
			gen={team.gen}
			label='Type matchups'
			groups={[
				{ key: 'picks', rows },
				{ key: 'totals', rows: summaryRows('totals', typeSummary(team, picks), ['net', 'count']) },
			]}
		/>
	);
};

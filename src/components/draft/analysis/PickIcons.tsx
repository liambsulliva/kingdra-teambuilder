import { PokemonIcon } from '@/components/pokemon/PokemonIcon';
import type { SidePick } from '@/lib/draft/analysis';

/** Picks as a row of icons, named for screen readers and on hover. */
export const PickIcons = ({ picks, isEnd = false }: { picks: SidePick[]; isEnd?: boolean }) => (
	<span className={`flex min-w-0 flex-1 flex-wrap items-center gap-0.5 ${isEnd ? 'justify-end' : ''}`}>
		{picks.map(({ key, species }) => (
			<span key={key} title={species}>
				<PokemonIcon species={species} size={24} />
				<span className='sr-only'>{species}</span>
			</span>
		))}
		{!picks.length && <span className='text-xs text-muted'>None</span>}
	</span>
);

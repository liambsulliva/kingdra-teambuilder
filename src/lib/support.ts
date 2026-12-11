import { learnableMoves } from './dex';
import type { Team } from './model';

/** The support moves the card points out, grouped by the job they do. */
export const SUPPORT: { name: string; moves: string[] }[] = [
	{
		name: 'Hazards',
		moves: [
			'Stealth Rock',
			'Spikes',
			'Toxic Spikes',
			'Sticky Web',
			'Defog',
			'Rapid Spin',
		],
	},
	{
		name: 'Momentum',
		moves: ['U-turn', 'Volt Switch', 'Flip Turn', 'Parting Shot'],
	},
	{ name: 'Disruption', moves: ['Taunt', 'Knock Off'] },
	{ name: 'Status', moves: ['Toxic', 'Will-O-Wisp', 'Thunder Wave'] },
	{ name: 'Terrain', moves: ['Ice Spinner'] },
];

export interface SupportGroup {
	name: string;
	/** The entries from this category the species can learn, as named in SUPPORT. */
	moves: string[];
}

const toId = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const cache = new Map<string, Promise<SupportGroup[]>>();

/** Support categories a species can know at its level in the team's format, each with its matching moves. Reads the same learnsets as the move picker, so Champions uses its own. */
export function supportFor(
	team: Team,
	species: string,
	level: number
): Promise<SupportGroup[]> {
	const key = `${team.mode}:${team.gen}:${team.format}:${species}:${level}`;
	let found = cache.get(key);
	if (!found) {
		found = (async () => {
			const learnable = new Set(
				(await learnableMoves(team, species, level)).map((m) => m.id as string)
			);
			return SUPPORT.map(({ name, moves }) => ({
				name,
				moves: moves.filter((m) => learnable.has(toId(m))),
			})).filter((g) => g.moves.length);
		})();
		found.catch(() => cache.delete(key));
		cache.set(key, found);
	}
	return found;
}

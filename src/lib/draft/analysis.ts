import { Dex } from '@pkmn/dex';
import { abilitiesFor, defaultLevel, getSpecies, learnableMoves, typesForGen } from '../dex';
import { STATS, type PokemonSet, type StatID, type Team } from '../model';
import { damageTaken } from '../matchups';
import { SUPPORT } from '../support';
import { priceOf, teamSpecies } from './draft';
import type { Draft } from './types';

type Context = Pick<Team, 'mode' | 'gen' | 'format'>;

export interface SidePick {
	key: string;
	species: string;
	/** Absent when the board doesn't list the species. */
	points?: number;
	/** A battle team member's set ability, absent for draft picks. */
	ability?: string;
}

/** One set of Pokémon the draft views can show: the roster, a coach's picks or a battle team. */
export interface Side {
	id: string;
	name: string;
	group: 'Drafts' | 'Battle teams';
	picks: SidePick[];
}

export const ROSTER_SIDE = 'roster';

//* returns a species the board can list, Champions Megas included
export const boardSpecies = (team: Context, name: string) => {
	const found = getSpecies(team, name);
	if (found) return found;
	const raw = Dex.species.get(name);
	return raw.exists ? raw : undefined;
};

//* returns the Mega a member becomes with its held stone, or its own species
export const playedAs = (member: Pick<PokemonSet, 'species' | 'item'>) => {
	const stones = Dex.items.get(member.item).megaStone as Record<string, string> | undefined;
	return stones?.[member.species] ?? member.species;
};

//* returns a battle team's members as picks, each played as its Mega and with its set ability
export const memberPicks = (team: Pick<Team, 'members'>, points: (species: string) => number | undefined = () => undefined): SidePick[] =>
	team.members.map((member) => {
		const species = playedAs(member);
		// a Mega has its own ability, not the one set on its base form
		const ability = species === member.species && member.ability ? member.ability : undefined;
		return { key: member.uid, species, points: points(species) ?? points(member.species), ability };
	});

export const sidesOf = (draft: Pick<Draft, 'league' | 'settings' | 'roster'>, teams: Team[]): Side[] => {
	const { league, settings, roster } = draft;
	const points = (species: string) => priceOf(league, species)?.points;
	const coaches = league.coaches
		.filter((coach) => coach.picks.length)
		.map((coach): Side => ({
			id: `coach:${coach.name}`,
			name: coach.name === settings.coach ? `${coach.name} on the sheet` : coach.name,
			group: 'Drafts',
			picks: coach.picks.map((pick, i) => ({ key: `${i}:${pick.species}`, species: pick.species, points: points(pick.species) })),
		}));
	const isOwn = (side: Side) => side.id === `coach:${settings.coach}`;
	return [
		{
			id: ROSTER_SIDE,
			name: 'Your roster',
			group: 'Drafts',
			picks: roster.map((entry) => ({ key: entry.uid, species: entry.species, points: points(entry.species) })),
		},
		// the user's own column repeats the roster, so rivals come first
		...coaches.filter((side) => !isOwn(side)),
		...coaches.filter(isOwn),
		...teams
			.filter((team) => team.members.length)
			.map((team): Side => ({
				id: `team:${team.id}`,
				name: team.name,
				group: 'Battle teams',
				picks: memberPicks(team, points),
			})),
	];
};

export const totalPoints = (picks: SidePick[]) => picks.reduce((sum, pick) => sum + (pick.points ?? 0), 0);

export const typesOf = (team: Context, name: string): string[] => [...(boardSpecies(team, name)?.types ?? [])];

export const abilitiesOf = (team: Team, name: string): string[] => {
	const known = abilitiesFor(team, name).map((a) => a.ability.name as string);
	return known.length ? known : Object.values(boardSpecies(team, name)?.abilities ?? {}).filter((a): a is string => !!a);
};

export interface TypeSummary {
	type: string;
	weak: number;
	resist: number;
	/** Resistances and immunities minus weaknesses. */
	net: number;
	/** Picks that have this type. */
	count: number;
}

//* the abilities a pick's matchups count, its set ability or every one its species can have
export const pickAbilities = (team: Team, pick: SidePick): string[] => (pick.ability ? [pick.ability] : abilitiesOf(team, pick.species));

//* what a pick takes from an attacking type, 1 when the board doesn't know its types
export const pickTakes = (team: Team, pick: SidePick, attack: string) => {
	const types = typesOf(team, pick.species);
	return types.length ? damageTaken(team, attack, types, pickAbilities(team, pick)) : 1;
};

export const typeSummary = (team: Team, picks: SidePick[]): TypeSummary[] => {
	const known = picks.filter((pick) => typesOf(team, pick.species).length);
	return typesForGen(team.gen).map((type) => {
		const hits = known.map((pick) => pickTakes(team, pick, type));
		const weak = hits.filter((x) => x > 1).length;
		const resist = hits.filter((x) => x < 1).length;
		return { type, weak, resist, net: resist - weak, count: known.filter((pick) => typesOf(team, pick.species).includes(type)).length };
	});
};

export type StatKey = StatID | 'bst';
export const STAT_KEYS: StatKey[] = [...STATS, 'bst'];

export interface StatRow {
	pick: SidePick;
	stats: Record<StatKey, number>;
}

export const statRows = (team: Context, picks: SidePick[]): StatRow[] =>
	picks.flatMap((pick) => {
		const base = boardSpecies(team, pick.species)?.baseStats;
		if (!base) return [];
		return [{ pick, stats: { ...base, bst: STATS.reduce((sum, stat) => sum + base[stat], 0) } }];
	});

export const sortByStat = (rows: StatRow[], stat: StatKey, isAscending = false) =>
	[...rows].sort((a, b) => (isAscending ? 1 : -1) * (a.stats[stat] - b.stats[stat]) || a.pick.species.localeCompare(b.pick.species));

export const averageStats = (rows: StatRow[]) =>
	Object.fromEntries(STAT_KEYS.map((stat) => [stat, rows.length ? Math.round(rows.reduce((sum, row) => sum + row.stats[stat], 0) / rows.length) : 0])) as Record<StatKey, number>;

//* pairs two sides at each value of a stat, highest first
export const statLadder = (left: StatRow[], right: StatRow[], stat: StatKey) => {
	const values = [...new Set([...left, ...right].map((row) => row.stats[stat]))].sort((a, b) => b - a);
	const at = (rows: StatRow[], value: number) => rows.filter((row) => row.stats[stat] === value).map((row) => row.pick);
	return values.map((value) => ({ value, left: at(left, value), right: at(right, value) }));
};

const SUPPORT_MOVES = new Set(SUPPORT.flatMap((group) => group.moves));

/** The support moves each species can learn, by species. */
export type Learners = ReadonlyMap<string, ReadonlySet<string>>;

export const loadLearners = async (team: Team, species: string[]): Promise<Learners> => {
	const entries = await Promise.all(
		species.map(async (name) => {
			// a Mega learns what its base form learns
			const moves = await learnableMoves(team, teamSpecies(name), defaultLevel(team));
			return [name, new Set(moves.map((move) => move.name as string).filter((move) => SUPPORT_MOVES.has(move)))] as const;
		})
	);
	return new Map(entries);
};

export const learnersOf = (learners: Learners, picks: SidePick[], move: string) => picks.filter((pick) => learners.get(pick.species)?.has(move));

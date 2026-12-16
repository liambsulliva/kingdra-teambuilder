import { fieldsFor, getNature } from '@/lib/dex';
import {
	STATS,
	STAT_LABELS,
	type PokemonSet,
	type StatID,
	type StatTable,
	type Team,
} from '@/lib/model';
import { findMoveType, findSpecies } from './dexFallback';

export type RowValue =
	| { kind: 'text'; text: string; isMuted?: boolean }
	| { kind: 'type'; type: string }
	| { kind: 'moves'; moves: { name: string; type?: string }[] }
	| { kind: 'nature'; name: string; plus?: StatID; minus?: StatID }
	| { kind: 'stats'; stats: StatTable; plus?: StatID; minus?: StatID };

export interface MemberRow {
	label: string;
	/** Starts a new group, so a hairline goes above it. */
	isGroupStart?: boolean;
	valueFor: (member: PokemonSet) => RowValue | null;
}

const natureOf = (team: Team, member: PokemonSet) => {
	const nature = getNature(team, member.nature);
	return nature && nature.plus !== nature.minus
		? { plus: nature.plus, minus: nature.minus }
		: {};
};

const MAX_IV = 31;
const MAX_DV = 15;

const text = (value: string, empty: string): RowValue =>
	value
		? { kind: 'text', text: value }
		: { kind: 'text', text: empty, isMuted: true };

//* the rows this team's format has, leaving out any row that would be blank for every member
export const memberRows = (team: Team): MemberRow[] => {
	const fields = fieldsFor(team);
	const rows: (MemberRow | false)[] = [
		fields.item && {
			label: 'Item',
			valueFor: (m) => text(m.item, 'No item'),
		},
		fields.ability && {
			label: 'Ability',
			valueFor: (m) => text(m.ability, 'Not set'),
		},
		fields.tera && {
			label: 'Tera',
			valueFor: (m) => {
				const type = m.teraType || findSpecies(team, m.species)?.types[0];
				return type ? { kind: 'type', type } : null;
			},
		},
		{
			label: 'Moves',
			isGroupStart: true,
			valueFor: (m) =>
				m.moves.length
					? {
							kind: 'moves',
							moves: m.moves.map((name) => ({
								name,
								type: findMoveType(team, name),
							})),
						}
					: text('', 'No moves'),
		},
		fields.nature && {
			label: 'Nature',
			isGroupStart: true,
			valueFor: (m) =>
				m.nature
					? { kind: 'nature', name: m.nature, ...natureOf(team, m) }
					: text('', 'Neutral'),
		},
		fields.level && {
			label: 'Level',
			isGroupStart: !fields.nature,
			valueFor: (m) => (m.level === 100 ? null : text(String(m.level), '')),
		},
		fields.evs && {
			label: fields.statPoints ? 'Points' : 'EVs',
			isGroupStart: !fields.nature,
			valueFor: (m) =>
				STATS.some((stat) => m.evs[stat])
					? { kind: 'stats', stats: m.evs, ...natureOf(team, m) }
					: null,
		},
		fields.ivs && {
			label: fields.dv ? 'DVs' : 'IVs',
			isGroupStart: !fields.nature,
			valueFor: (m) => {
				const shownAs = (stat: StatID) =>
					fields.dv ? Math.floor(m.ivs[stat] / 2) : m.ivs[stat];
				const max = fields.dv ? MAX_DV : MAX_IV;
				const lowered = STATS.filter((stat) => shownAs(stat) !== max).map(
					(stat) => `${shownAs(stat)} ${STAT_LABELS[stat]}`
				);
				return lowered.length ? text(lowered.join(', '), '') : null;
			},
		},
	];
	const shown = rows.filter(
		(row): row is MemberRow => !!row && team.members.some(row.valueFor)
	);
	// level, EVs and IVs share one group, so only its first row draws the line
	const spread = ['Level', 'Points', 'EVs', 'DVs', 'IVs'];
	const first = shown.findIndex(({ label }) => spread.includes(label));
	return shown.map((row, index) =>
		spread.includes(row.label) && index !== first
			? { ...row, isGroupStart: false }
			: row
	);
};

import { Dex } from '@pkmn/dex';
import { formatInfo } from './dex';
import {
	MAX_TEAM_SIZE,
	normalizeSet,
	type PokemonSet,
	type Team,
} from './model';

export interface SharedTeam {
	slug: string;
	team: Team;
	updatedAt: number;
	expiresAt?: number;
}

export interface ShareLink {
	slug: string;
	teamId: string;
	updatedAt: number;
	hash: string;
	expiresAt?: number;
}

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const SLUG_LENGTH = 10;
export const SLUG_PATTERN = /^[0-9A-Za-z]{10}$/;

export const MAX_TEAM_NAME = 60;
export const MAX_NICKNAME = 18; // Showdown's own limit
const MAX_DEX_NAME = 40; // longer than any name in the dex
const ID_PATTERN = /^[\w-]{1,64}$/;

export const newSlug = (): string => {
	let slug = '';
	while (slug.length < SLUG_LENGTH) {
		const bytes = crypto.getRandomValues(new Uint8Array(SLUG_LENGTH * 2));
		// 248 is the last multiple of 62 in a byte, higher values would favor some characters
		const usable = Array.from(bytes).filter((byte) => byte < 248);
		slug += usable.map((byte) => BASE62[byte % 62]).join('');
	}
	return slug.slice(0, SLUG_LENGTH);
};

export const sharePath = (slug: string) => `/t/${slug}`;

const isId = (value: unknown): value is string =>
	typeof value === 'string' && ID_PATTERN.test(value);

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

// joiners and the emoji selector stay, because emoji and some scripts need them
const INVISIBLE =
	/(?![\u{200c}\u{200d}\u{fe0f}])[\p{Default_Ignorable_Code_Point}\p{Cs}\u{2800}\u{fff9}-\u{fffb}]/gu;
const STACKED_MARKS = /[\p{M}\u{200c}\u{200d}]{4,}/gu;
const STRAY_JOINERS = /(?<!\S)[\u{200c}\u{200d}\u{fe0f}]+/gu;

//* strips control, invisible and text direction characters, plus stacks of combining marks
const cleanText = (value: unknown, max: number) => {
	if (typeof value !== 'string') return '';
	return value
		.slice(0, max * 20)
		.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
		.replace(INVISIBLE, '')
		.replace(STACKED_MARKS, '')
		.replace(STRAY_JOINERS, '')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, max)
		.replace(/\p{Cs}/gu, '') // half of an emoji the cut went through
		.trim();
};

interface DexEntry {
	exists: boolean;
	name: string;
}

const dexName = <T extends DexEntry>(
	table: { get: (name: string) => T },
	value: unknown,
	isAllowed: (entry: T) => boolean = () => true
) => {
	if (typeof value !== 'string' || !value || value.length > MAX_DEX_NAME)
		return '';
	const entry = table.get(value);
	return entry.exists && isAllowed(entry) ? entry.name : '';
};

const number = (value: unknown) =>
	typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const GENDERS: unknown[] = ['M', 'F', 'N'];
const NOT_HIDDEN_POWER = ['Normal', 'Fairy', 'Stellar'];

const sanitizeMember = (input: unknown): PokemonSet | null => {
	if (!isFields(input)) return null;
	// the dex reports "constructor" as a species that exists, with number 0
	const species = dexName(Dex.species, input.species, (s) => s.num !== 0);
	if (!species) return null;
	const stats = (value: unknown) =>
		(isFields(value) ? value : {}) as PokemonSet['evs'];
	const moves = Array.isArray(input.moves) ? input.moves : [];
	const set = normalizeSet({
		species,
		name: cleanText(input.name, MAX_NICKNAME),
		item: dexName(Dex.items, input.item),
		ability: dexName(Dex.abilities, input.ability),
		nature: dexName(Dex.natures, input.nature),
		gender: GENDERS.includes(input.gender)
			? (input.gender as PokemonSet['gender'])
			: '',
		shiny: input.shiny === true,
		happiness: number(input.happiness) ?? 255,
		pokeball: dexName(Dex.items, input.pokeball, (item) => !!item.isPokeball),
		level: number(input.level) ?? 100,
		evs: stats(input.evs),
		ivs: stats(input.ivs),
		moves: moves.map((move) => dexName(Dex.moves, move)),
		hpType: dexName(
			Dex.types,
			input.hpType,
			(type) => !NOT_HIDDEN_POWER.includes(type.name)
		),
		dynamaxLevel: number(input.dynamaxLevel) ?? 10,
		gigantamax: input.gigantamax === true,
		teraType: dexName(Dex.types, input.teraType),
	});
	return { ...set, uid: isId(input.uid) ? input.uid : '' };
};

const sanitizeFormat = (format: unknown, gen: number) => {
	// a Showdown backup can name a format like gen9ou-box
	const id =
		typeof format === 'string'
			? format.match(/^gen\d[a-z0-9]+/)?.[0]
			: undefined;
	return id && formatInfo(id, gen) ? id : `gen${gen}ou`;
};

//* rebuilds a team from known fields only, because visitors see whatever comes out
export const sanitizeTeam = (input: unknown): Team | null => {
	if (!isFields(input)) return null;
	const { id, mode, gen, members } = input;
	if (!isId(id)) return null;
	if (mode !== 'competitive' && mode !== 'casual') return null;
	if (typeof gen !== 'number' || !Number.isInteger(gen) || gen < 1 || gen > 9)
		return null;
	if (!Array.isArray(members)) return null;

	const kept = members
		.map(sanitizeMember)
		.filter((member): member is PokemonSet => !!member)
		.slice(0, MAX_TEAM_SIZE);
	if (!kept.length) return null;
	const uids = new Set(kept.map(({ uid }) => uid));
	const hasUids = uids.size === kept.length && !uids.has('');

	return {
		id,
		name: cleanText(input.name, MAX_TEAM_NAME) || 'Untitled team',
		mode,
		gen,
		format: mode === 'casual' ? 'casual' : sanitizeFormat(input.format, gen),
		members: hasUids
			? kept
			: kept.map((member, index) => ({ ...member, uid: `m${index}` })),
	};
};

//* ignores uids, key order and unknown fields, so only a visible change gives a new hash
export const teamHash = (team: Team): string => {
	const clean = sanitizeTeam(team);
	const text = JSON.stringify(
		clean && {
			...clean,
			members: clean.members.map((member) => ({ ...member, uid: '' })),
		}
	);
	// cyrb53, which finds changes and is no protection against a forged match
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	Array.from({ length: text.length }, (_, i) => text.charCodeAt(i)).forEach(
		(code) => {
			h1 = Math.imul(h1 ^ code, 2654435761);
			h2 = Math.imul(h2 ^ code, 1597334677);
		}
	);
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
	h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
	h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
};

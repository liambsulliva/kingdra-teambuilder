import { Dex } from '@pkmn/dex';
import { newTeam, uid, type PokemonSet, type Team } from '../model';
import type { Draft, DraftSettings, League, RosterEntry, TierEntry } from './types';

/** The formats Draft Mode offers. The other draft formats stay in the dex for later. */
export const DRAFT_MODE_FORMATS = [
	{ value: 'gen9championsou', label: 'Champions OU' },
	{ value: 'gen9championsnatdexdraft', label: 'Champions National Dex' },
] as const;
export const DEFAULT_FORMAT = 'gen9championsou';
export const isSupported = (format: unknown): format is string => DRAFT_MODE_FORMATS.some((f) => f.value === format);

/** The first value the sheet gives for a figure, preferring cells over prose. */
export const firstFound = (found: { value: number }[], fallback: number) => found[0]?.value ?? fallback;

/** The settings the dialog starts from for a freshly read league. */
export function defaultSettings(league: League, previous?: DraftSettings): DraftSettings {
	return {
		format: [previous?.format, league.rules.format].find(isSupported) ?? DEFAULT_FORMAT,
		points: firstFound(league.budget.points, 100),
		picks: firstFound(league.budget.picks, 11),
		coach: [previous?.coach, league.you].find((name) => league.coaches.some((c) => c.name === name)) ?? null,
	};
}

export const priceOf = (league: League, species: string): TierEntry | undefined => league.tiers.find((t) => t.species === species);

/**
 * Every Pokémon other coaches have drafted, with the coach. A sheet can list one Pokémon under two coaches;
 * when the user's own coach is one of them, the sheet says it is theirs, so it isn't taken.
 * Someone who isn't a coach in the league is only planning, so nothing is taken for them.
 */
export function takenBy(draft: Pick<Draft, 'league' | 'settings'>): Map<string, string> {
	if (!draft.settings.coach) return new Map();
	const mine = new Set(draft.league.coaches.find((c) => c.name === draft.settings.coach)?.picks.map((p) => p.species));
	const out = new Map<string, string>();
	for (const coach of draft.league.coaches) {
		if (coach.name === draft.settings.coach) continue;
		for (const pick of coach.picks) if (!mine.has(pick.species) && !out.has(pick.species)) out.set(pick.species, coach.name);
	}
	return out;
}

/** What a pick costs: its points on the board, or nothing once the board no longer lists it. */
export const costOf = (league: League, entry: Pick<RosterEntry, 'species'>) => priceOf(league, entry.species)?.points ?? 0;

export function balance(draft: Pick<Draft, 'league' | 'settings' | 'roster'>) {
	const points = draft.roster.reduce((sum, entry) => sum + costOf(draft.league, entry), 0);
	return {
		points,
		pointsLeft: draft.settings.points - points,
		picks: draft.roster.length,
		picksLeft: draft.settings.picks - draft.roster.length,
	};
}

export type PickState =
	| { ok: true; price: TierEntry }
	| { ok: false; reason: 'drafted' | 'banned' | 'unlisted' | 'taken' | 'full' | 'budget'; message: string; price?: TierEntry };

/** Whether the user can draft a species now, and if not, why. */
export function pickState(draft: Pick<Draft, 'league' | 'settings' | 'roster'>, species: string, taken = takenBy(draft)): PickState {
	const price = priceOf(draft.league, species);
	if (draft.roster.some((r) => r.species === species)) return { ok: false, reason: 'drafted', message: `${species} is on your roster`, price };
	if (draft.league.banned.includes(species)) return { ok: false, reason: 'banned', message: `${species} is banned in this league` };
	if (!price) return { ok: false, reason: 'unlisted', message: `${species} isn't on the draft board` };
	const coach = taken.get(species);
	if (coach) return { ok: false, reason: 'taken', message: `${coach} drafted ${species}`, price };
	const b = balance(draft);
	if (b.picksLeft <= 0) return { ok: false, reason: 'full', message: `Your roster is full at ${draft.settings.picks} picks`, price };
	if (price.points > b.pointsLeft) return { ok: false, reason: 'budget', message: `${species} costs ${price.points} pts and you have ${b.pointsLeft} left`, price };
	return { ok: true, price };
}

const species = (name: string) => Dex.species.get(name);

/** The species a pick puts on a team: a Mega goes on as its base form, holding its stone. */
export function teamSpecies(name: string) {
	const s = species(name);
	return s.isMega ? (s.battleOnly as string | undefined) ?? s.baseSpecies : s.name;
}

export const megaStone = (name: string) => {
	const s = species(name);
	return s.isMega ? (s.requiredItem ?? null) : null;
};

/** Roster entries that can go on a team as this species, leaving out any another coach has taken. */
export function entriesFor(draft: Pick<Draft, 'league' | 'settings' | 'roster'>, name: string, taken = takenBy(draft)) {
	return draft.roster.filter((r) => teamSpecies(r.species) === name && !taken.has(r.species));
}

/** Why a species can't join a draft team, or null when it can. */
export function teamRefusal(draft: Pick<Draft, 'league' | 'settings' | 'roster'>, name: string) {
	const taken = takenBy(draft);
	const resolved = species(name).exists ? species(name).name : name;
	if (entriesFor(draft, resolved, taken).length) return null;
	const own = draft.roster.find((r) => teamSpecies(r.species) === resolved);
	if (own) return `${taken.get(own.species)} drafted ${own.species}, so it can't go on a team`;
	return `${resolved} isn't on your roster. Draft it first`;
}

/** A new member for a rostered species. A Mega pick (with no base-form pick) holds its stone. */
export function rosterSet(draft: Pick<Draft, 'league' | 'settings' | 'roster'>, set: PokemonSet): PokemonSet {
	const entries = entriesFor(draft, set.species);
	if (!entries.length) return set;
	const base = entries.find((e) => !species(e.species).isMega);
	const mega = entries.find((e) => species(e.species).isMega);
	return { ...set, item: !base && mega ? (megaStone(mega.species) ?? set.item) : set.item };
}

/** Draft rules Showdown can't check, as legality problems by member. */
export function draftIssues(draft: Pick<Draft, 'league' | 'settings' | 'roster'>, team: Team): Record<string, string[]> {
	const out: Record<string, string[]> = {};
	const taken = takenBy(draft);
	const add = (m: PokemonSet, problem: string) => (out[m.uid] ||= []).push(problem);
	for (const m of team.members) {
		const name = m.name || m.species;
		const entries = entriesFor(draft, m.species, taken);
		if (!entries.length) {
			add(m, teamRefusal(draft, m.species) ?? `${name} isn't on your roster`);
			continue;
		}
		const megaPick = entries.find((e) => species(e.species).isMega);
		const basePick = entries.find((e) => !species(e.species).isMega);
		const stone = Dex.items.get(m.item);
		// A base-form pick can't Mega Evolve unless the Mega was drafted too.
		if (stone.exists && stone.megaStone && !megaPick) {
			const megaName = Object.values(stone.megaStone as Record<string, string>)[0];
			if (megaName && teamSpecies(megaName) === m.species) add(m, `${name} holds ${stone.name}, but ${megaName} isn't on your roster`);
		}
		if (megaPick && !basePick && megaStone(megaPick.species) !== m.item)
			add(m, `${name} was drafted as ${megaPick.species}, so it must hold ${megaStone(megaPick.species)}`);
	}
	return out;
}

/** What to call the league's source at the start of a sentence. */
export const siteOf = (league: League) => (league.source.kind === 'drafteon' ? 'Drafteon' : 'The sheet');

export interface Suggestion {
	/** Stable per line of the sheet, so a dismissal outlives a sync that doesn't change it. */
	key: string;
	/** The sheet's value for that line; a dismissal holds only while it matches. */
	value: string;
	kind: 'add' | 'release';
	species: string;
	message: string;
}

/** Every way the user's roster differs from the sheet, dismissed or not. */
export function allSuggestions(draft: Draft): Suggestion[] {
	const out: Suggestion[] = [];
	const taken = takenBy(draft);
	const mine = draft.league.coaches.find((c) => c.name === draft.settings.coach);
	const site = siteOf(draft.league);
	for (const entry of draft.roster) {
		const coach = taken.get(entry.species);
		if (coach) out.push({ key: `release:${entry.species}`, value: coach, kind: 'release', species: entry.species, message: `${coach} drafted ${entry.species}. Release it from your roster?` });
		else if (entry.dropped) out.push({ key: `drop:${entry.species}`, value: '', kind: 'release', species: entry.species, message: `${site} no longer has ${entry.species} on your team. Release it from your roster?` });
	}
	for (const pick of mine?.picks ?? []) {
		if (!draft.roster.some((r) => r.species === pick.species))
			out.push({ key: `add:${pick.species}`, value: '', kind: 'add', species: pick.species, message: `${site} has ${pick.species} on your team. Add it to your roster?` });
	}
	return out;
}

/** The changes still waiting: the ones the user hasn't dismissed. */
export function suggestions(draft: Draft): Suggestion[] {
	return allSuggestions(draft).filter((s) => draft.dismissed[s.key] !== s.value);
}

const pts = (n: number) => `${n} ${n === 1 ? 'pt' : 'pts'}`;

/**
 * Why a suggested add can't join the roster yet, or null when its points fit. The sheet already counts the pick,
 * but the roster still stays within the budget, so the add waits until the points are there.
 */
export function addRefusal(draft: Pick<Draft, 'league' | 'settings' | 'roster'>, species: string): string | null {
	const price = priceOf(draft.league, species);
	const left = Math.max(0, balance(draft).pointsLeft);
	if (!price || price.points <= left) return null;
	return `${species} needs ${pts(price.points)}. You have ${pts(left)} left.`;
}

/** What Accept all takes: every release, which refunds its points first, then each add in order while its points still fit. */
export function acceptable(draft: Pick<Draft, 'league' | 'settings' | 'roster'>, list: Suggestion[]): Suggestion[] {
	const released = new Set(list.filter((s) => s.kind === 'release').map((s) => s.species));
	let left = Math.max(0, balance({ ...draft, roster: draft.roster.filter((r) => !released.has(r.species)) }).pointsLeft);
	const out: Suggestion[] = [];
	for (const s of list) {
		if (s.kind === 'release') {
			out.push(s);
			continue;
		}
		const cost = priceOf(draft.league, s.species)?.points ?? 0;
		if (cost > left) continue;
		left -= cost;
		out.push(s);
	}
	return out;
}

/** Whether two reads are of one league. A new file counts as the same league, since its name may change between uploads. */
function isSameLeague(a: League, b: League) {
	if (a.source.kind === 'google' && b.source.kind === 'google') return a.source.sheetId === b.source.sheetId;
	if (a.source.kind === 'drafteon' && b.source.kind === 'drafteon') return a.source.leagueId === b.source.leagueId;
	return a.source.kind === b.source.kind;
}

/**
 * Whether confirming setup puts the coach's picks straight on the roster. It does for a league's first import. Once there is
 * a roster for that league, a new read only suggests its changes in Draft sync.
 */
export function fillsRoster(previous: Pick<Draft, 'league' | 'settings' | 'roster'> | null | undefined, league: League, settings: DraftSettings) {
	if (!previous || !isSameLeague(previous.league, league)) return true;
	const isNewRead = league !== previous.league || settings.coach !== previous.settings.coach;
	return isNewRead && !previous.roster.length;
}

/** The roster after the league is read again, marking picks the coach's team had before and has no longer. */
export function markDropped(roster: RosterEntry[], before: League, after: League, coach: string | null): RosterEntry[] {
	const picksIn = (league: League) => new Set(league.coaches.find((c) => c.name === coach)?.picks.map((p) => p.species));
	if (!coach || !after.coaches.some((c) => c.name === coach) || !isSameLeague(before, after)) return roster;
	const had = picksIn(before);
	const has = picksIn(after);
	return roster.map(({ dropped, ...entry }) => (!has.has(entry.species) && (dropped || had.has(entry.species)) ? { ...entry, dropped: true } : entry));
}

/** The draft with its coach's picks on the roster. The league already counts them, so they go on even past the points budget. */
export function withCoachPicks(draft: Draft): Draft {
	const adds = allSuggestions(draft).filter((s) => s.kind === 'add');
	return { ...draft, roster: [...draft.roster, ...adds.map((s) => newRosterEntry(s.species))] };
}

/** The draft a confirmed setup starts, or the existing one re-read against a new sheet. Picks and teams are kept. */
export function startDraft(league: League, settings: DraftSettings, previous?: Draft): Draft {
	const format = settings.format;
	const teams = previous?.teams.length
		? previous.teams.map((t) => ({ ...t, mode: 'competitive' as const, gen: 9, format }))
		: [newTeam({ name: 'Week 1', format, gen: 9, mode: 'competitive' })];
	return {
		league,
		settings,
		roster: previous ? markDropped(previous.roster, previous.league, league, previous.settings.coach === settings.coach ? settings.coach : null) : [],
		teams,
		openTeamId: previous && teams.some((t) => t.id === previous.openTeamId) ? previous.openTeamId : teams[0].id,
		dismissed: previous?.dismissed ?? {},
	};
}

export const newRosterEntry = (species: string): RosterEntry => ({ uid: uid(), species });

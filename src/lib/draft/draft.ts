import { Dex } from '@pkmn/dex';
import { newTeam, uid, type PokemonSet, type Team } from '../model';
import type { Draft, DraftSettings, League, RosterEntry, TierEntry } from './types';

export const canTera = (format: string) => !format.startsWith('gen9champions');

/** The first value the sheet gives for a figure, preferring cells over prose. */
export const firstFound = (found: { value: number }[], fallback: number) => found[0]?.value ?? fallback;

/** The settings the dialog starts from for a freshly read league. */
export function defaultSettings(league: League, previous?: DraftSettings): DraftSettings {
	return {
		format: previous?.format ?? league.rules.format ?? 'gen9championsdraft',
		points: firstFound(league.budget.points, 100),
		teraPoints: firstFound(league.budget.teraPoints, 0),
		picks: firstFound(league.budget.picks, 11),
		coach: previous?.coach && league.coaches.some((c) => c.name === previous.coach) ? previous.coach : null,
	};
}

export const priceOf = (league: League, species: string): TierEntry | undefined => league.tiers.find((t) => t.species === species);

/**
 * Every Pokémon other coaches have drafted, with the coach. A sheet can list one Pokémon under two coaches;
 * when the user's own coach is one of them, the sheet says it is theirs, so it isn't taken.
 */
export function takenBy(draft: Pick<Draft, 'league' | 'settings'>): Map<string, string> {
	const mine = new Set(draft.league.coaches.find((c) => c.name === draft.settings.coach)?.picks.map((p) => p.species));
	const out = new Map<string, string>();
	for (const coach of draft.league.coaches) {
		if (coach.name === draft.settings.coach) continue;
		for (const pick of coach.picks) if (!mine.has(pick.species) && !out.has(pick.species)) out.set(pick.species, coach.name);
	}
	return out;
}

export const hasTera = (league: League) => league.tiers.some((t) => t.tera !== null);

/**
 * A Tera Captain's Tera Points: the sheet's Tera value when it gives one, else the Pokémon's own points. Captains map
 * on to the Pokémon's points, so an 8 and a 2 point captain fill 10 Tera Points, as does one 10 point captain.
 */
export const teraCost = (price: TierEntry) => price.tera ?? price.points;

/** Captains are in play when the league has Tera Points to spend on them, or Tera values to price them by. */
export const captainsOn = (draft: Pick<Draft, 'league' | 'settings'>) => draft.settings.teraPoints > 0 || hasTera(draft.league);

/** What a pick costs: a Tera Captain costs its Tera Points (see teraCost), any other pick its points. */
export function costOf(league: League, entry: Pick<RosterEntry, 'species' | 'captain'>) {
	const price = priceOf(league, entry.species);
	if (!price) return 0;
	return entry.captain ? teraCost(price) : price.points;
}

export function balance(draft: Pick<Draft, 'league' | 'settings' | 'roster'>) {
	let points = 0;
	let tera = 0;
	for (const entry of draft.roster) {
		points += costOf(draft.league, entry);
		const price = entry.captain ? priceOf(draft.league, entry.species) : undefined;
		if (price) tera += teraCost(price);
	}
	return {
		points,
		pointsLeft: draft.settings.points - points,
		tera,
		teraLeft: draft.settings.teraPoints - tera,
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

/**
 * A new member for a rostered species. A Mega pick (with no base-form pick) holds its stone; a Tera Captain
 * brings its Tera type when the format can Terastallize.
 */
export function rosterSet(draft: Pick<Draft, 'league' | 'settings' | 'roster'>, set: PokemonSet): PokemonSet {
	const entries = entriesFor(draft, set.species);
	if (!entries.length) return set;
	const base = entries.find((e) => !species(e.species).isMega);
	const mega = entries.find((e) => species(e.species).isMega);
	const captain = entries.find((e) => e.captain && e.teraType);
	return {
		...set,
		item: !base && mega ? (megaStone(mega.species) ?? set.item) : set.item,
		teraType: captain && canTera(draft.settings.format) ? captain.teraType : set.teraType,
	};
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
		if (canTera(draft.settings.format) && hasTera(draft.league) && m.teraType && !entries.some((e) => e.captain))
			add(m, `${name} isn't a Tera Captain, so it can't Terastallize`);
	}
	return out;
}

export interface Suggestion {
	/** Stable per line of the sheet, so a dismissal outlives a sync that doesn't change it. */
	key: string;
	/** The sheet's value for that line; a dismissal holds only while it matches. */
	value: string;
	kind: 'add' | 'release' | 'captain' | 'uncaptain' | 'reprice' | 'banned';
	species: string;
	message: string;
}

/** Where the user's roster differs from the sheet, as changes they can accept or dismiss. */
export function suggestions(draft: Draft): Suggestion[] {
	const out: Suggestion[] = [];
	const taken = takenBy(draft);
	const mine = draft.league.coaches.find((c) => c.name === draft.settings.coach);
	for (const entry of draft.roster) {
		const coach = taken.get(entry.species);
		if (coach) out.push({ key: `release:${entry.species}`, value: coach, kind: 'release', species: entry.species, message: `${coach} drafted ${entry.species}. Release it from your roster?` });
		if (draft.league.banned.includes(entry.species))
			out.push({ key: `banned:${entry.species}`, value: 'banned', kind: 'banned', species: entry.species, message: `${entry.species} is now banned in this league. It stays on your roster until you release it.` });
		const price = priceOf(draft.league, entry.species);
		if (price && price.points !== entry.paid)
			out.push({
				key: `reprice:${entry.species}`,
				value: String(price.points),
				kind: 'reprice',
				species: entry.species,
				message: `${entry.species} is ${points(price.points)} on the sheet now, was ${points(entry.paid)}. Its cost on your roster has updated to match.`,
			});
	}
	for (const pick of mine?.picks ?? []) {
		const entry = draft.roster.find((r) => r.species === pick.species);
		if (!entry) {
			out.push({ key: `add:${pick.species}`, value: pick.captain ? 'T' : '', kind: 'add', species: pick.species, message: `The sheet has ${pick.species} on your team. Add it to your roster?` });
			continue;
		}
		// A captain the user marked by hand, for planning, stays marked unless the sheet itself says otherwise.
		if (pick.captain !== entry.captain && (pick.captain || !entry.planned))
			out.push({
				key: `captain:${pick.species}`,
				value: pick.captain ? 'T' : '',
				kind: pick.captain ? 'captain' : 'uncaptain',
				species: pick.species,
				message: pick.captain ? `The sheet marks ${pick.species} as a Tera Captain. Mark it here too?` : `The sheet doesn't mark ${pick.species} as a Tera Captain. Unmark it here too?`,
			});
	}
	return out.filter((s) => draft.dismissed[s.key] !== s.value);
}

/**
 * Why a pick can't be a Tera Captain as things stand, or null. `current` is what the pick costs now as a plain
 * pick: 0 when it isn't on the roster yet. The user's own captain marks and the sheet's both go through here.
 */
export function captainRefusal(draft: Pick<Draft, 'league' | 'settings' | 'roster'>, species: string, current: number): string | null {
	const price = priceOf(draft.league, species);
	if (!price) return `${species} isn't on the draft board`;
	const cost = teraCost(price);
	const b = balance(draft);
	if (cost > b.teraLeft) return `${species} needs ${cost} Tera Points and you have ${b.teraLeft} left`;
	if (cost - current > b.pointsLeft) return `As a Tera Captain ${species} costs ${cost} pts, more than you have left`;
	return null;
}

/**
 * Why a sync change can't land yet, or null. A sheet pick or captain mark that would go past the points, picks or
 * Tera Points waits, with this reason, until the user frees room. Releases and acknowledgements never wait.
 */
export function syncRefusal(draft: Pick<Draft, 'league' | 'settings' | 'roster'>, change: Suggestion): string | null {
	const { species } = change;
	if (change.kind === 'add') {
		const price = priceOf(draft.league, species);
		const coach = takenBy(draft).get(species);
		if (draft.league.banned.includes(species)) return `${species} is banned in this league`;
		if (coach) return `${coach} drafted ${species}`;
		if (!price) return `${species} isn't on the draft board`;
		const b = balance(draft);
		if (b.picksLeft <= 0) return `Your roster is full at ${draft.settings.picks} picks`;
		if (change.value === 'T') return captainRefusal(draft, species, 0);
		if (price.points > b.pointsLeft) return `${species} costs ${price.points} pts and you have ${b.pointsLeft} left`;
		return null;
	}
	if (change.kind === 'captain') {
		const entry = draft.roster.find((r) => r.species === species);
		return entry ? captainRefusal(draft, species, costOf(draft.league, entry)) : null;
	}
	return null;
}

/** The draft with one sync change applied. A release is not handled here: it may take a pick off a team, which the store checks. */
export function withSuggestion(draft: Draft, change: Suggestion): Draft {
	const { roster } = draft;
	switch (change.kind) {
		case 'add':
			return roster.some((r) => r.species === change.species)
				? draft
				: { ...draft, roster: [...roster, newRosterEntry(change.species, priceOf(draft.league, change.species)?.points ?? 0, change.value === 'T')] };
		case 'captain':
		case 'uncaptain':
			return { ...draft, roster: roster.map((r) => (r.species === change.species ? { ...r, captain: change.kind === 'captain' } : r)) };
		case 'reprice':
			return { ...draft, roster: roster.map((r) => (r.species === change.species ? { ...r, paid: Number(change.value) } : r)) };
		case 'banned':
			return { ...draft, dismissed: { ...draft.dismissed, [change.key]: change.value } };
		default:
			return draft;
	}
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
		roster: previous?.roster ?? [],
		teams,
		openTeamId: previous && teams.some((t) => t.id === previous.openTeamId) ? previous.openTeamId : teams[0].id,
		dismissed: previous?.dismissed ?? {},
	};
}

export const newRosterEntry = (species: string, paid: number, captain = false): RosterEntry => ({ uid: uid(), species, captain, teraType: '', paid, planned: false });

const points = (n: number) => `${n} ${n === 1 ? 'pt' : 'pts'}`;

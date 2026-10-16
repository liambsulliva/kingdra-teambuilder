import { beforeEach, describe, expect, it } from 'vitest';
import { balance, costOf, newRosterEntry, pickState, startDraft, suggestions, syncRefusal, type Suggestion } from '@/lib/draft/draft';
import { normalizeDraft } from '@/lib/draft/normalize';
import type { Draft, DraftSettings, League, RosterEntry } from '@/lib/draft/types';
import { emptyLibrary, newSet, newTeam, normalizeLibrary, type Library } from '@/lib/model';
import { useStore } from '@/lib/store';
import { resetStore } from '../helpers/env';

const s = () => useStore.getState();

/** A league in the shape the parser produces: Liam is the user's coach, Ava has Zamazenta and Hoopa-Unbound. */
function league(over: Partial<League> = {}): League {
	return {
		source: { kind: 'file', name: 'League.xlsx' },
		title: 'League',
		syncedAt: 1,
		tiers: [
			{ species: 'Kyurem', points: 20, tera: 9 },
			{ species: 'Hoopa-Unbound', points: 20, tera: 8 },
			{ species: 'Tyranitar', points: 8, tera: null },
			{ species: 'Latias', points: 8, tera: null },
			{ species: 'Zamazenta', points: 8, tera: null },
		],
		banned: ['Calyrex-Shadow'],
		complexBans: [],
		coaches: [
			{
				name: 'Liam',
				picks: [
					{ species: 'Kyurem', captain: true },
					{ species: 'Tyranitar', captain: false },
					{ species: 'Latias', captain: false },
				],
			},
			{
				name: 'Ava',
				picks: [
					{ species: 'Zamazenta', captain: false },
					{ species: 'Hoopa-Unbound', captain: false },
				],
			},
		],
		budget: { points: [{ value: 40, where: 'Data!B1' }], teraPoints: [{ value: 12, where: 'Data!B2' }], picks: [{ value: 6, where: 'Rules!A2' }] },
		rules: { format: 'gen9ou', level: 50, custom: ['OHKO Clause'], enforced: ['Level 50'], notEnforced: [] },
		unmatched: [],
		...over,
	};
}

const settings = (over: Partial<DraftSettings> = {}): DraftSettings => ({ format: 'gen9ou', points: 40, teraPoints: 12, picks: 6, coach: 'Liam', ...over });

/** A draft with one team, the league above and the given roster. */
function draftOf(roster: RosterEntry[] = [], over: Partial<Draft> = {}): Draft {
	const team = newTeam({ id: 'week-1', name: 'Week 1', format: 'gen9ou', gen: 9, mode: 'competitive' });
	return { league: league(), settings: settings(), roster, teams: [team], openTeamId: team.id, dismissed: {}, ...over };
}

/** A roster entry as the user would have it: the price they saw, and the captain's Tera type when it has one. */
const pick = (species: string, paid: number, captain = false, teraType = '') => ({ ...newRosterEntry(species, paid, captain), teraType });

const kinds = (list: Suggestion[]) => list.map((x) => `${x.kind}:${x.species}`);

beforeEach(() => {
	localStorage.clear();
	resetStore();
});

describe('pricing and budget', () => {
	it('charges a Tera Captain its Tera value, and any other pick its points', () => {
		const l = league();
		expect(costOf(l, { species: 'Kyurem', captain: true })).toBe(9);
		expect(costOf(l, { species: 'Kyurem', captain: false })).toBe(20);
		// A species with no Tera value of its own maps on to its points: an 8 point captain costs 8 Tera Points.
		expect(costOf(l, { species: 'Latias', captain: true })).toBe(8);
	});

	it('sums points, picks and Tera Points left over the roster', () => {
		const b = balance(draftOf([pick('Kyurem', 20, true), pick('Tyranitar', 8)]));
		expect(b).toMatchObject({ points: 17, pointsLeft: 23, picks: 2, picksLeft: 4, tera: 9, teraLeft: 3 });
	});
});

describe('pickState', () => {
	it('allows a Pokémon that fits', () => {
		expect(pickState(draftOf(), 'Latias').ok).toBe(true);
	});

	it('refuses a Pokémon already on the roster, banned, off the board, or taken', () => {
		const d = draftOf([pick('Latias', 8)]);
		expect(pickState(d, 'Latias')).toMatchObject({ ok: false, reason: 'drafted' });
		expect(pickState(d, 'Calyrex-Shadow')).toMatchObject({ ok: false, reason: 'banned' });
		expect(pickState(d, 'Pikachu')).toMatchObject({ ok: false, reason: 'unlisted' });
		expect(pickState(d, 'Zamazenta')).toMatchObject({ ok: false, reason: 'taken', message: 'Ava drafted Zamazenta' });
	});

	it('refuses a full roster and a pick past the budget', () => {
		expect(pickState(draftOf([pick('Tyranitar', 8)], { settings: settings({ picks: 1 }) }), 'Latias')).toMatchObject({ reason: 'full' });
		expect(pickState(draftOf([pick('Tyranitar', 8)], { settings: settings({ points: 10 }) }), 'Kyurem')).toMatchObject({ reason: 'budget' });
	});
});

describe('sync suggestions', () => {
	it('offers to add each pick on the user’s Drafts column that is not on the roster', () => {
		const list = suggestions(draftOf());
		expect(kinds(list)).toEqual(['add:Kyurem', 'add:Tyranitar', 'add:Latias']);
		expect(list[0].value).toBe('T');
	});

	it('offers to release a pick another coach has taken', () => {
		const list = suggestions(draftOf([pick('Zamazenta', 8)]));
		expect(list).toContainEqual(expect.objectContaining({ kind: 'release', species: 'Zamazenta', message: 'Ava drafted Zamazenta. Release it from your roster?' }));
	});

	it('offers captain and uncaptain marks where the sheet and the roster differ', () => {
		expect(kinds(suggestions(draftOf([pick('Kyurem', 20, false)])))).toContain('captain:Kyurem');
		expect(kinds(suggestions(draftOf([pick('Tyranitar', 8, true)])))).toContain('uncaptain:Tyranitar');
	});

	it('flags a pick newly banned in the league, until it is released or acknowledged', () => {
		const list = suggestions(draftOf([pick('Calyrex-Shadow', 0)]));
		expect(list).toContainEqual(expect.objectContaining({ kind: 'banned', species: 'Calyrex-Shadow', value: 'banned' }));
	});

	it('reports a pick the sheet has repriced, and the price the user last saw', () => {
		const list = suggestions(draftOf([pick('Latias', 6)]));
		expect(list).toContainEqual(expect.objectContaining({ kind: 'reprice', species: 'Latias', value: '8' }));
		expect(list.find((x) => x.kind === 'reprice')!.message).toBe('Latias is 8 pts on the sheet now, was 6 pts. Its cost on your roster has updated to match.');
		expect(kinds(suggestions(draftOf([pick('Latias', 8)])))).not.toContain('reprice:Latias');
	});

	it('hides a dismissed suggestion until its line on the sheet changes', () => {
		const d = draftOf([pick('Latias', 6)], { dismissed: { 'reprice:Latias': '8' } });
		expect(kinds(suggestions(d))).not.toContain('reprice:Latias');
		const changed = { ...d, league: league({ tiers: league().tiers.map((t) => (t.species === 'Latias' ? { ...t, points: 9 } : t)) }) };
		expect(suggestions(changed)).toContainEqual(expect.objectContaining({ kind: 'reprice', value: '9' }));
	});
});

describe('sync refusals', () => {
	it('refuses a sheet pick that is banned, and a captain mark the Tera Points cannot cover', () => {
		const banned = draftOf([], { league: league({ coaches: [{ name: 'Liam', picks: [{ species: 'Calyrex-Shadow', captain: false }] }, { name: 'Ava', picks: [] }] }) });
		expect(syncRefusal(banned, suggestions(banned)[0])).toBe('Calyrex-Shadow is banned in this league');
		// Tyranitar has no Tera value of its own, so as a captain it costs its 8 points from the Tera Points.
		const captain = { key: 'add:Tyranitar', value: 'T', kind: 'add' as const, species: 'Tyranitar', message: '' };
		expect(syncRefusal(draftOf(), captain)).toBeNull();
		expect(syncRefusal(draftOf([], { settings: settings({ teraPoints: 5 }) }), captain)).toBe('Tyranitar needs 8 Tera Points and you have 5 left');
	});

	it('lets a release through, and a change that fits', () => {
		const release = { key: 'release:Zamazenta', value: 'Ava', kind: 'release' as const, species: 'Zamazenta', message: '' };
		expect(syncRefusal(draftOf([pick('Zamazenta', 8)], { settings: settings({ points: 0 }) }), release)).toBeNull();
		expect(syncRefusal(draftOf(), suggestions(draftOf()).find((x) => x.species === 'Latias')!)).toBeNull();
	});
});

describe('manual Tera Captains', () => {
	it('lets the user mark any pick as a captain, for planning, and it costs its points from the Tera Points', () => {
		resetStore({ ...emptyLibrary(), draft: draftOf([pick('Latias', 8)], { settings: settings({ teraPoints: 10 }) }) });
		s().setDraftMode(true);
		const latias = s().library.draft!.roster[0];
		s().setCaptain(latias.uid, true);
		expect(s().library.draft!.roster[0]).toMatchObject({ captain: true, planned: true });
		expect(balance(s().library.draft!).teraLeft).toBe(2);
		s().setCaptain(latias.uid, false);
		expect(s().library.draft!.roster[0]).toMatchObject({ captain: false, planned: false });
	});

	it('a planned captain survives a sync that does not mark it, and a sheet mark still adds one', () => {
		const planned = { ...pick('Latias', 8, true), planned: true };
		const d = draftOf([planned, pick('Kyurem', 20)]);
		expect(kinds(suggestions(d))).not.toContain('uncaptain:Latias');
		expect(kinds(suggestions(d))).toContain('captain:Kyurem');
	});

	it('sets the roster Tera type on the team members of that captain, in Draft Mode', () => {
		const team = newTeam({ id: 'week-1', name: 'Week 1', format: 'gen9ou', gen: 9, mode: 'competitive', members: [newSet('Latias')] });
		const entry = pick('Latias', 8, true);
		resetStore({ ...emptyLibrary(), draft: draftOf([entry], { teams: [team] }) });
		s().setDraftMode(true);
		s().setCaptainType(entry.uid, 'Ice');
		expect(s().library.teams[0].members[0].teraType).toBe('Ice');
	});

	it('does not copy a Tera type into a format that cannot Terastallize', () => {
		const team = newTeam({ id: 'week-1', name: 'Week 1', format: 'gen9championsou', gen: 9, mode: 'competitive', members: [newSet('Latias')] });
		const entry = pick('Latias', 8, true);
		resetStore({ ...emptyLibrary(), draft: draftOf([entry], { teams: [team], settings: settings({ format: 'gen9championsou' }) }) });
		s().setDraftMode(true);
		s().setCaptainType(entry.uid, 'Ice');
		expect(s().library.teams[0].members[0].teraType).toBe('');
	});
});

describe('starting a draft', () => {
	it('moves existing teams into the league format, and makes a first team when there are none', () => {
		const existing = draftOf([pick('Latias', 8)]);
		const next = startDraft(league({ rules: { ...league().rules, format: 'gen9draft' } }), settings({ format: 'gen9draft' }), {
			...existing,
			teams: [newTeam({ name: 'Casual', mode: 'casual', format: 'casual', gen: 7 })],
		});
		expect(next.teams[0]).toMatchObject({ name: 'Casual', mode: 'competitive', gen: 9, format: 'gen9draft' });
		expect(next.roster).toEqual(existing.roster);
		expect(startDraft(league(), settings()).teams[0]).toMatchObject({ name: 'Week 1', format: 'gen9ou', gen: 9, mode: 'competitive' });
	});
});

describe('saved drafts', () => {
	it('keeps the price a pick was saved at, and prices an old pick at the sheet’s', () => {
		const d = normalizeDraft({
			...draftOf(),
			roster: [
				{ uid: 'a', species: 'Latias', captain: false, teraType: '', paid: 6 },
				{ uid: 'b', species: 'Tyranitar', captain: false, teraType: '' },
			],
		});
		expect(d!.roster.map((r) => [r.species, r.paid])).toEqual([
			['Latias', 6],
			['Tyranitar', 8],
		]);
	});

	it('round-trips through the library with the draft intact', () => {
		const lib: Library = { ...emptyLibrary(), draft: draftOf([pick('Latias', 8)]) };
		const back = normalizeLibrary(JSON.parse(JSON.stringify(lib)));
		expect(back.draft?.roster).toEqual(lib.draft!.roster);
		expect(back.draft?.league.coaches).toEqual(lib.draft!.league.coaches);
		expect(normalizeLibrary(JSON.parse(JSON.stringify(emptyLibrary()))).draft).toBeUndefined();
	});
});

describe('draft mode in the store', () => {
	it('asks for a sheet when there is none, and stays off if the user cancels', () => {
		s().setDraftMode(true);
		expect(s().dialog).toBe('draftSetup');
		expect(s().draftMode).toBe(false);
		s().setDialog(null);
		expect(s().draftMode).toBe(false);
		expect(localStorage.getItem('kingdra.draftMode')).not.toBe('on');
	});

	it('starts a draft from a confirmed setup, and saves the mode for this viewer', () => {
		s().setDraftMode(true);
		s().confirmDraft(league(), settings());
		expect(s()).toMatchObject({ draftMode: true, dialog: null });
		expect(s().library.teams.map((t) => t.name)).toEqual(['Week 1']);
		expect(localStorage.getItem('kingdra.draftMode')).toBe('on');
	});

	it('swaps to the draft and back, leaving the stock teams exactly as they were', () => {
		resetStore({ ...emptyLibrary(), teams: [newTeam({ name: 'Stock Team', members: [newSet('Pikachu')] })], draft: draftOf() });
		s().setDraftMode(true);
		expect(s().library.teams.map((t) => t.name)).toEqual(['Week 1']);
		s().setDraftMode(false);
		expect(s().library.teams.map((t) => t.name)).toEqual(['Stock Team']);
		expect(s().library.teams[0].members[0].species).toBe('Pikachu');
		expect(s().library.draft?.roster).toEqual([]);
	});

	it('refuses a taken or over-budget pick with a reason, and drafts a free one at its price', () => {
		resetStore({ ...emptyLibrary(), draft: draftOf([pick('Tyranitar', 8)], { settings: settings({ points: 10 }) }) });
		s().setDraftMode(true);
		expect(s().draftPick('Zamazenta')).toBe(false);
		expect(s().toasts.at(-1)?.message).toBe('Ava drafted Zamazenta');
		expect(s().draftPick('Kyurem')).toBe(false);
		expect(s().toasts.at(-1)?.message).toBe('Kyurem costs 20 pts and you have 2 left');
		expect(s().draftPick('Latias')).toBe(false);
		expect(s().library.draft!.roster).toHaveLength(1);
		resetStore({ ...emptyLibrary(), draft: draftOf() });
		s().setDraftMode(true);
		expect(s().draftPick('Latias')).toBe(true);
		expect(s().library.draft!.roster[0]).toMatchObject({ species: 'Latias', paid: 8 });
	});

	it('asks before releasing a pick a team uses, and removes it from that team once confirmed', () => {
		const team = newTeam({ id: 'week-1', name: 'Week 1', format: 'gen9ou', gen: 9, mode: 'competitive', members: [newSet('Zamazenta')] });
		const entry = pick('Zamazenta', 8);
		resetStore({ ...emptyLibrary(), draft: draftOf([entry], { teams: [team] }) });
		s().setDraftMode(true);
		s().releasePick(entry.uid);
		expect(s()).toMatchObject({ dialog: 'releasePick', pendingRelease: entry.uid });
		expect(s().library.draft!.roster).toHaveLength(1);
		s().confirmRelease();
		expect(s().library.draft!.roster).toEqual([]);
		expect(s().library.teams[0].members).toEqual([]);
	});

	it('releases a pick no team uses at once', () => {
		const entry = pick('Latias', 8);
		resetStore({ ...emptyLibrary(), draft: draftOf([entry]) });
		s().setDraftMode(true);
		s().releasePick(entry.uid);
		expect(s().dialog).toBeNull();
		expect(s().library.draft!.roster).toEqual([]);
	});

	it('accept all keeps a pick a team uses until it is released with its confirm, and applies the rest', () => {
		const team = newTeam({ id: 'week-1', name: 'Week 1', format: 'gen9ou', gen: 9, mode: 'competitive', members: [newSet('Zamazenta')] });
		resetStore({ ...emptyLibrary(), draft: draftOf([pick('Zamazenta', 8), pick('Hoopa-Unbound', 20), pick('Latias', 6)], { teams: [team] }) });
		s().setDraftMode(true);
		s().acceptAllSuggestions(suggestions(s().library.draft!));
		const roster = s().library.draft!.roster.map((r) => r.species);
		expect(roster).toContain('Zamazenta');
		expect(roster).not.toContain('Hoopa-Unbound');
		expect(s().library.draft!.roster.find((r) => r.species === 'Latias')!.paid).toBe(8);
		expect(s().library.teams[0].members.map((m) => m.species)).toEqual(['Zamazenta']);
		expect(s().toasts.at(-1)?.message).toBe('A pick is on a team. Release it one at a time to confirm.');
	});

	it('refuses a sheet captain mark past the Tera Points, with the reason, and keeps it listed', () => {
		resetStore({ ...emptyLibrary(), draft: draftOf([pick('Kyurem', 20), pick('Tyranitar', 8)], { settings: settings({ teraPoints: 5 }) }) });
		s().setDraftMode(true);
		const mark = suggestions(s().library.draft!).find((x) => x.kind === 'captain')!;
		s().acceptSuggestion(mark);
		expect(s().library.draft!.roster.find((r) => r.species === 'Kyurem')!.captain).toBe(false);
		expect(s().toasts.at(-1)?.message).toBe('Kyurem needs 9 Tera Points and you have 5 left');
		expect(kinds(suggestions(s().library.draft!))).toContain('captain:Kyurem');
	});
	it('still refuses a captain the user marks past the Tera Points', () => {
		resetStore({ ...emptyLibrary(), draft: draftOf([pick('Kyurem', 20), pick('Tyranitar', 8)], { settings: settings({ teraPoints: 5 }) }) });
		s().setDraftMode(true);
		const [kyurem, tyranitar] = s().library.draft!.roster;
		s().setCaptain(kyurem.uid, true);
		expect(s().toasts.at(-1)?.message).toBe('Kyurem needs 9 Tera Points and you have 5 left');
		expect(s().library.draft!.roster[0].captain).toBe(false);
		s().setCaptain(tyranitar.uid, true);
		expect(s().toasts.at(-1)?.message).toBe('Tyranitar needs 8 Tera Points and you have 5 left');
	});

	it('refuses a sheet pick past the points, with the reason, and keeps it listed', () => {
		resetStore({ ...emptyLibrary(), draft: draftOf([], { settings: settings({ points: 5 }) }) });
		s().setDraftMode(true);
		// The sheet marks Kyurem a captain: it would cost its 9 Tera Points' worth of points, more than the 5 left.
		s().acceptSuggestion(suggestions(s().library.draft!).find((x) => x.species === 'Kyurem')!);
		expect(s().library.draft!.roster).toEqual([]);
		expect(s().toasts.at(-1)?.message).toBe('As a Tera Captain Kyurem costs 9 pts, more than you have left');
		s().acceptSuggestion(suggestions(s().library.draft!).find((x) => x.species === 'Latias')!);
		expect(s().library.draft!.roster).toEqual([]);
		expect(s().toasts.at(-1)?.message).toBe('Latias costs 8 pts and you have 5 left');
		expect(kinds(suggestions(s().library.draft!))).toEqual(expect.arrayContaining(['add:Kyurem', 'add:Latias']));
	});

	it('accept all takes the changes in order, and refuses the ones that no longer fit', () => {
		resetStore({ ...emptyLibrary(), draft: draftOf([], { settings: settings({ points: 10 }) }) });
		s().setDraftMode(true);
		s().acceptAllSuggestions(suggestions(s().library.draft!));
		// Kyurem as a captain costs 9 of the 10 points. Tyranitar and Latias need 8 each, so both wait.
		expect(s().library.draft!.roster.map((r) => r.species)).toEqual(['Kyurem']);
		expect(s().toasts.at(-1)?.message).toBe('2 sync changes wait. Tyranitar costs 8 pts and you have 1 left.');
		expect(kinds(suggestions(s().library.draft!))).toEqual(expect.arrayContaining(['add:Tyranitar', 'add:Latias']));
	});

	it('accept all lets a release free room for the changes after it', () => {
		// Hoopa-Unbound is taken by Ava and uses all 20 points. Releasing it leaves room for Kyurem and Tyranitar, not Latias.
		resetStore({ ...emptyLibrary(), draft: draftOf([pick('Hoopa-Unbound', 20)], { settings: settings({ points: 20 }) }) });
		s().setDraftMode(true);
		s().acceptAllSuggestions(suggestions(s().library.draft!));
		expect(s().library.draft!.roster.map((r) => r.species)).toEqual(['Kyurem', 'Tyranitar']);
		expect(s().toasts.at(-1)?.message).toBe('1 sync change waits. Latias costs 8 pts and you have 3 left.');
	});
	it('acknowledges a reprice by taking the new price, and a banned pick by hiding it', () => {
		resetStore({ ...emptyLibrary(), draft: draftOf([pick('Latias', 6), pick('Calyrex-Shadow', 0)]) });
		s().setDraftMode(true);
		const reprice = suggestions(s().library.draft!).find((x) => x.kind === 'reprice')!;
		s().acceptSuggestion(reprice);
		expect(s().library.draft!.roster.find((r) => r.species === 'Latias')!.paid).toBe(8);
		const banned = suggestions(s().library.draft!).find((x) => x.kind === 'banned')!;
		s().acceptSuggestion(banned);
		expect(kinds(suggestions(s().library.draft!))).not.toContain('banned:Calyrex-Shadow');
	});

	it('dismissing a suggestion hides it', () => {
		resetStore({ ...emptyLibrary(), draft: draftOf([pick('Latias', 6)]) });
		s().setDraftMode(true);
		const reprice = suggestions(s().library.draft!).find((x) => x.kind === 'reprice')!;
		s().dismissSuggestion(reprice);
		expect(kinds(suggestions(s().library.draft!))).not.toContain('reprice:Latias');
	});
});

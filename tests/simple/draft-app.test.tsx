import { describe, expect, it } from 'vitest';
import { newRosterEntry } from '@/lib/draft/draft';
import type { Draft, DraftSettings, League, RosterEntry } from '@/lib/draft/types';
import { emptyLibrary, newSet, newTeam, type Library } from '@/lib/model';
import { useStore } from '@/lib/store';
import { mockApi, resetStore, seedLocalLibrary } from '../helpers/env';
import { byLabel, button, flush, hasText, queryByLabel, renderApp, waitFor } from '../helpers/render';

const s = () => useStore.getState();

const league = (over: Partial<League> = {}): League => ({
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
	rules: { format: 'gen9ou', level: 50, custom: [], enforced: [], notEnforced: [] },
	unmatched: [],
	...over,
});

const settings: DraftSettings = { format: 'gen9ou', points: 40, teraPoints: 12, picks: 6, coach: 'Liam' };

const pick = (species: string, paid: number, captain = false): RosterEntry => ({ ...newRosterEntry(species, paid, captain), teraType: '' });

/** A library with one draft in Draft Mode, its roster and one team that holds the given species. */
function draftLibrary(roster: RosterEntry[], over: Partial<League> = {}, members: string[] = []): Library {
	const team = newTeam({ id: 'week-1', name: 'Week 1', format: 'gen9ou', gen: 9, mode: 'competitive', members: members.map((m) => newSet(m)) });
	const draft: Draft = { league: league(over), settings, roster, teams: [team], openTeamId: team.id, dismissed: {} };
	return { ...emptyLibrary(), draft };
}

/**
 * Save the library and the Draft Mode choice, as a returning user has them. The app resumes the draft when it mounts,
 * so the test renders from storage rather than switching the mode on in the store.
 */
function enterDraft(library: Library) {
	seedLocalLibrary(library);
	localStorage.setItem('kingdra.draftMode', 'on');
	resetStore(library);
}

describe('Draft Mode in the app', () => {
	it('shows the balance in the Teams panel, as well as on the board', async () => {
		enterDraft(draftLibrary([pick('Tyranitar', 8)]));
		await renderApp();
		expect(byLabel('Teams').textContent).toContain('of 40 pts left');
		expect(byLabel('Draft board').textContent).toContain('of 40 pts left');
	});

	it('shows a taken card with the coach who has it, and disables it', async () => {
		enterDraft(draftLibrary([]));
		await renderApp();
		const card = byLabel('Draft board').querySelector<HTMLButtonElement>('button[title="Ava drafted Hoopa-Unbound"]')!;
		expect(card.textContent).toContain('Taken by Ava');
		expect(card.getAttribute('aria-disabled')).toBe('true');
	});

	it('prices a drafted captain at its Tera value, as the roster and balance do', async () => {
		enterDraft(draftLibrary([{ ...pick('Kyurem', 20, true), teraType: 'Ice' }]));
		await renderApp();
		const card = byLabel('Draft board').querySelector<HTMLButtonElement>('button[title="Kyurem is on your roster"]')!;
		expect(card.textContent).toContain('9 pts');
		expect(card.textContent).toContain('Tera 9');
	});

	it('names the sheet control Replace sheet', async () => {
		enterDraft(draftLibrary([]));
		await renderApp();
		expect(queryByLabel('Replace sheet')).not.toBeNull();
		expect(queryByLabel('League sheet')).toBeNull();
	});

	it('gives a first-time setup one line on what Draft Mode is', async () => {
		resetStore(emptyLibrary());
		s().setDialog('draftSetup');
		await renderApp();
		expect(hasText('Draft mode is a separate workspace for one draft.')).toBe(true);
	});

	it('labels an acknowledged price change and a new ban as Got it', async () => {
		enterDraft(draftLibrary([pick('Latias', 6), pick('Calyrex-Shadow', 0)]));
		await renderApp();
		// Mounting resumes the draft and resets the right panel, so the sync view opens once the app is up.
		s().setInspector('draftSync');
		await flush();
		expect(button('Got it')).toBeTruthy();
		expect(hasText('Latias is 8 pts on the sheet now, was 6 pts.')).toBe(true);
		expect(hasText('Calyrex-Shadow is now banned in this league.')).toBe(true);
	});

	it('keeps a pick on a team when accept all runs, and says why', async () => {
		enterDraft(draftLibrary([pick('Zamazenta', 8), pick('Hoopa-Unbound', 20)], {}, ['Zamazenta']));
		await renderApp();
		s().setInspector('draftSync');
		await flush();
		button('Accept all').click();
		await waitFor(() => s().toasts.at(-1)?.message);
		// The sheet's three picks join, the free release goes, and the pick on a team waits for its own confirm.
		const roster = s().library.draft!.roster.map((r) => r.species);
		expect(roster).toEqual(expect.arrayContaining(['Zamazenta', 'Kyurem', 'Tyranitar', 'Latias']));
		expect(roster).not.toContain('Hoopa-Unbound');
		expect(s().toasts.at(-1)?.message).toBe('A pick is on a team. Release it one at a time to confirm.');
	});

	it('shows the captain count and the Tera Points left in the roster stat bar, with no Tera values on the sheet', async () => {
		const noTera = league().tiers.map((t) => ({ ...t, tera: null }));
		enterDraft(draftLibrary([{ ...pick('Latias', 8, true), teraType: 'Ice' }], { tiers: noTera }));
		await renderApp();
		const bar = byLabel('Teams').textContent ?? '';
		expect(bar).not.toContain('Tera Captain');
		expect(bar).toContain('of 12 Tera Points left');
		expect(queryByLabel('Unmark as Tera Captain')).not.toBeNull();
	});

	it('puts the captain Tera type dropdown on the points line of the roster chip', async () => {
		const noTera = league().tiers.map((t) => ({ ...t, tera: null }));
		enterDraft(draftLibrary([{ ...pick('Latias', 8, true), planned: true, teraType: '' }], { tiers: noTera }));
		await renderApp();
		const select = byLabel<HTMLSelectElement>('Tera type for Latias');
		// The points line is the select's nearest whitespace-nowrap row.
		expect(select.closest('.whitespace-nowrap')?.textContent).toContain('8 pts');
		// The crown on the chip says it is a captain, so the points line carries no label.
		expect(select.closest('.whitespace-nowrap')?.textContent).not.toContain('Tera Captain');
	});

	it('locks the team builder Tera type for a roster captain', async () => {
		const lib = draftLibrary([pick('Latias', 8, true)]);
		lib.draft!.roster[0].teraType = 'Ice';
		lib.draft!.teams[0].members = [{ ...newSet('Latias'), teraType: 'Ice' }];
		enterDraft(lib);
		await renderApp();
		s().setInspector('tera');
		await flush();
		expect(hasText('Set on the draft roster')).toBe(true);
		expect(hasText('Latias is a Tera Captain.')).toBe(true);
	});

	it('keeps a captain unmarkable when the league has no Tera Points to price it by', async () => {
		const noTera = league().tiers.map((t) => ({ ...t, tera: null }));
		const lib = draftLibrary([pick('Latias', 8, true)], { tiers: noTera });
		lib.draft!.settings.teraPoints = 0;
		enterDraft(lib);
		await renderApp();
		expect(queryByLabel('Unmark as Tera Captain')).not.toBeNull();
	});

	it('focuses Cancel, not Release, when a release confirm opens', async () => {
		const entry = pick('Latias', 8);
		enterDraft(draftLibrary([entry], {}, ['Latias']));
		await renderApp();
		s().releasePick(entry.uid);
		await flush();
		expect((document.activeElement as HTMLElement | null)?.textContent).toBe('Cancel');
	});

	it('says why a sync failed, in a toast, not only in a tooltip', async () => {
		mockApi({
			'/api/draft/sheet': () =>
				new Response(JSON.stringify({ error: "Kingdra can't open this sheet. In Google Sheets, open Share and set General access to Anyone with the link, then try again." }), {
					status: 403,
					headers: { 'content-type': 'application/json' },
				}),
		});
		const live = league({ source: { kind: 'google', sheetId: 'draftFailSheet00000000001', url: 'https://docs.google.com/spreadsheets/d/draftFailSheet00000000001' } });
		enterDraft({ ...draftLibrary([]), draft: { ...draftLibrary([]).draft!, league: live } });
		await renderApp();
		await waitFor(() => s().toasts.some((t) => t.kind === 'error' && t.message.includes('Anyone with the link')));
		expect(s().draftSync.status).toBe('error');
	});
});

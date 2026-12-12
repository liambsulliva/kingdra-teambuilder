import { describe, expect, it } from 'vitest';
import { averageStats, learnersOf, loadLearners, playedAs, sidesOf, sortByStat, statLadder, statRows, totalPoints, typesOf, typeSummary, type SidePick } from '@/lib/draft/analysis';
import { defaultSettings, newRosterEntry, startDraft } from '@/lib/draft/draft';
import type { League } from '@/lib/draft/types';
import { emptyLibrary, newSet, newTeam } from '@/lib/model';
import { useStore } from '@/lib/store';
import { mockApi, resetStore, viewport } from '../helpers/env';
import { allByLabel, button, byLabel, click, flush, hasText, queryButton, queryByLabel, renderApp, select, waitFor } from '../helpers/render';

// the eight picks on the prep sheet this was built from, at its prices
const SHEET: [string, number][] = [
	['Annihilape', 21],
	['Meowscarada', 20],
	['Excadrill', 19],
	['Zangoose', 4],
	['Kingdra', 12],
	['Muk', 5],
	['Regidrago', 11],
	['Tinkaton', 8],
];
const RIVAL: [string, number][] = [
	['Garchomp', 17],
	['Pelipper', 5],
];
const FORMAT = 'gen9championsnatdexdraft';

const league: League = {
	source: { kind: 'file', name: 'league.xlsx' },
	title: 'League',
	syncedAt: 0,
	tiers: [...SHEET, ...RIVAL].map(([species, points]) => ({ species, points })),
	banned: [],
	complexBans: [],
	coaches: [
		{ name: 'Liam', picks: SHEET.map(([species]) => ({ species })) },
		{ name: 'Rival', picks: RIVAL.map(([species]) => ({ species })) },
		{ name: 'Late', picks: [] },
	],
	you: 'Liam',
	budget: { points: [{ value: 110, where: 'x' }], picks: [{ value: 12, where: 'x' }] },
	rules: { format: FORMAT, level: 50, custom: [], enforced: [], notEnforced: [] },
	unmatched: [],
};
const draft = () => ({ ...startDraft(league, defaultSettings(league)), roster: SHEET.map(([species]) => newRosterEntry(species)) });
const team = newTeam({ format: FORMAT });
const picks: SidePick[] = SHEET.map(([species, points]) => ({ key: species, species, points }));
const rivals: SidePick[] = RIVAL.map(([species, points]) => ({ key: species, species, points }));

describe('draft analysis matches the prep sheet', () => {
	it('adds up the points', () => expect(totalPoints(picks)).toBe(100));

	it('finds the same overall strengths and weaknesses', () => {
		const summary = typeSummary(team, picks);
		const signs = Object.fromEntries(summary.map((s) => [s.type, Math.sign(s.net)]));
		const reds = ['Fire', 'Ice', 'Fighting', 'Ground', 'Fairy'];
		const greys = ['Flying', 'Dragon'];
		for (const [type, sign] of Object.entries(signs)) expect([type, sign]).toEqual([type, reds.includes(type) ? -1 : greys.includes(type) ? 0 : 1]);
	});

	it('counts the types', () => {
		const counts = Object.fromEntries(typeSummary(team, picks).map((s) => [s.type, s.count]));
		expect(counts).toMatchObject({ Normal: 1, Fire: 0, Dragon: 2, Steel: 2, Fairy: 1, Poison: 1, Psychic: 0 });
	});

	it('sorts by speed and averages every stat', () => {
		const rows = statRows(team, picks);
		expect(sortByStat(rows, 'spe').map((r) => r.pick.species)).toEqual(['Meowscarada', 'Tinkaton', 'Annihilape', 'Zangoose', 'Excadrill', 'Kingdra', 'Regidrago', 'Muk']);
		expect(sortByStat(rows, 'spe', true)[0].pick.species).toBe('Muk');
		expect(averageStats(rows)).toMatchObject({ hp: 104, atk: 106, def: 71, spa: 71, spd: 79, spe: 88, bst: 520 });
	});

	it('lists who learns a support move', async () => {
		const learners = await loadLearners(team, picks.map((p) => p.species));
		const who = (move: string) => learnersOf(learners, picks, move).map((p) => p.species).sort();
		expect(who('Stealth Rock')).toEqual(['Annihilape', 'Excadrill', 'Tinkaton']);
		expect(who('Flip Turn')).toEqual(['Kingdra']);
		expect(who('Rapid Spin')).toEqual(['Excadrill']);
		expect(who('Sticky Web')).toEqual([]);
	});
});

describe('sides', () => {
	it('lists the roster, rivals, your own column, then battle teams, without empty coaches', () => {
		const d = draft();
		const teams = [newTeam({ name: 'Week 1', members: [newSet('Kingdra')] }), newTeam({ name: 'Empty' })];
		expect(sidesOf(d, teams).map((s) => s.name)).toEqual(['Your roster', 'Rival', 'Liam on the sheet', 'Week 1']);
	});

	it('reads a member holding its stone as the Mega', () => {
		expect(playedAs({ species: 'Gyarados', item: 'Gyaradosite' })).toBe('Gyarados-Mega');
		expect(playedAs({ species: 'Kingdra', item: 'Gyaradosite' })).toBe('Kingdra');
		expect(typesOf(team, 'Gyarados-Mega')).toEqual(['Water', 'Dark']);
	});

	it('pairs both sides at each value, highest first', () => {
		const ladder = statLadder(statRows(team, picks), statRows(team, rivals), 'spe');
		expect(ladder.slice(0, 2).map((r) => [r.value, r.left.length, r.right.length])).toEqual([
			[123, 1, 0],
			[102, 0, 1],
		]);
	});
});

/** Opens the app in Draft Mode with a full roster and one battle team member, and returns that member. */
const openDraft = async ({ unrostered = 0 } = {}) => {
	const d = draft();
	// leaving sheet picks off the roster makes sync suggestions
	d.roster = d.roster.slice(unrostered);
	const kingdra = newSet('Kingdra');
	d.teams[0].members.push(kingdra);
	resetStore({ ...emptyLibrary(), draft: d });
	useStore.getState().setDraftMode(true);
	// the app loads the guest library on mount, so it has to be the saved one
	localStorage.setItem('kingdra.library.v2', JSON.stringify({ ...emptyLibrary(), draft: d }));
	await renderApp();
	await waitFor(() => byLabel('Team views'));
	return kingdra;
};
const open = (name: string) => click(button(name, byLabel('Team views')));

const LAYOUTS = [
	['desktop', { mobile: false, merged: false }],
	['tablet', { mobile: false, merged: true }],
	['phone', { mobile: true, merged: false }],
] as const;

describe.each(LAYOUTS)('team views on %s', (layout, size) => {
	it('opens each view under its tab and comes back to Pokémon', async () => {
		Object.assign(viewport, size);
		await openDraft();
		expect(queryByLabel('Kingdra set')).toBeTruthy();

		open('Roster');
		expect(queryByLabel('Kingdra set')).toBeNull();
		expect(hasText('10 pts left')).toBe(true);
		expect(hasText('Defiant')).toBe(true);

		open('Types');
		expect(hasText('Meowscarada takes 4× from Bug', byLabel('Type matchups'))).toBe(true);

		open('Stats');
		const firstRow = () => byLabel('Base stats').querySelector('tbody tr')!.textContent;
		expect(firstRow()).toContain('Meowscarada');
		click(button('HP', byLabel('Base stats')));
		expect(firstRow()).toContain('Regidrago');

		open('Moves');
		await waitFor(() => expect(hasText('Excadrill', byLabel('Hazards'))).toBe(true));

		click(byLabel('Kingdra. Put on the card'));
		await flush();
		expect(queryByLabel('Kingdra set')).toBeTruthy();
		expect(button('Pokémon', byLabel('Team views')).getAttribute('aria-selected')).toBe('true');
	});

	it('puts the tabs above the card and side panel, and a team view in place of both', async () => {
		Object.assign(viewport, size);
		await openDraft();
		const tabs = byLabel('Team views');
		if (layout === 'phone') {
			// on a phone the strip sits at the top of the Party tab, over the card
			expect(tabs.compareDocumentPosition(byLabel('Kingdra set')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
			expect(tabs.className).toContain('mask-image');
		} else {
			expect(tabs.closest('aside')).toBeNull();
			expect(tabs.compareDocumentPosition(byLabel('Inspector')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		}
		if (layout === 'tablet') expect(queryByLabel('Party and card')).toBeTruthy();
		if (layout === 'desktop') expect(queryByLabel('Kingdra set')).toBeTruthy();

		open('Types');
		expect(queryByLabel('Inspector')).toBeNull();
		// the party row stays under a team view, so picks can still land on the team
		expect(queryByLabel('Kingdra. Put on the card')).toBeTruthy();
	});

	it('keeps the tab when a roster pick joins the team', async () => {
		Object.assign(viewport, size);
		await openDraft();
		open('Stats');
		useStore.getState().addMember('Muk');
		await flush();
		expect(button('Stats', byLabel('Team views')).getAttribute('aria-selected')).toBe('true');
	});
});

describe.each(LAYOUTS)('sync tab on %s', (layout, size) => {
	it('counts the waiting changes on its label and opens from the board', async () => {
		Object.assign(viewport, size);
		await openDraft({ unrostered: 1 });
		expect(button(/^Sync/, byLabel('Team views')).textContent).toBe('Sync 1');
		// the inspector no longer has a sync view of its own
		expect(queryByLabel('Draft sync')).toBeNull();
		if (layout === 'phone') click(button('Browse', document.querySelector('nav')!));
		click(button(/1 change on/));
		await flush();
		expect(button(/^Sync/, byLabel('Team views')).getAttribute('aria-selected')).toBe('true');
		expect(hasText('Annihilape', byLabel('Draft sync'))).toBe(true);
		expect(document.querySelector('[role="dialog"]')).toBeNull();
	});

	it('shows no count when nothing is waiting', async () => {
		Object.assign(viewport, size);
		await openDraft();
		expect(button(/^Sync/, byLabel('Team views')).textContent).toBe('Sync');
	});
});

describe('types tab', () => {
	it('shows the open team\'s coverage under its name, whichever side the grid shows', async () => {
		await openDraft();
		open('Types');
		const name = useStore.getState().library.teams.find((t) => t.id === useStore.getState().openTeamId)!.name;
		expect(byLabel<HTMLSelectElement>('Draft to show').value).toBe('roster');
		const coverage = byLabel(`${name} coverage`);
		expect(hasText(name, coverage)).toBe(true);
		expect(hasText('Weak to', coverage)).toBe(true);
		expect(hasText('Hits super effectively', coverage)).toBe(true);
	});
});

describe('legality tab', () => {
	it('lists the open team\'s issues with their fixes, and the side panel keeps only per-Pokémon editors', async () => {
		let uid = '';
		mockApi({ '/api/validate': () => ({ byMember: { [uid]: ['Kingdra has no moves.'] }, team: ['Your team has too few Pokémon.'], count: 2 }) });
		uid = (await openDraft()).uid;
		expect(queryByLabel('Team analysis')).toBeNull();
		expect(queryByLabel('Stats', byLabel('Inspector'))).toBeTruthy();

		open('Legality');
		const tab = await waitFor(() => byLabel(/legality$/));
		await waitFor(() => expect(hasText('2 Issues', tab)).toBe(true));
		expect(hasText('Your team has too few Pokémon.', tab)).toBe(true);
		expect(queryButton('Fix', tab)).toBeTruthy();
	});

	it('offers Team analysis beside the party outside Draft Mode', async () => {
		resetStore();
		await renderApp();
		useStore.getState().addMember('Garchomp');
		await flush();
		await click(byLabel('Team analysis'));
		expect(queryByLabel(`${useStore.getState().library.teams[0].name} analysis`)).toBeTruthy();
	});
});

describe('comparing drafts', () => {
	it('compares the roster with a coach across averages, rankings, types and moves', async () => {
		await openDraft();
		open('Compare');
		const part = (name: string) => click(button(name, byLabel('Comparison')));
		expect(byLabel<HTMLSelectElement>('Draft to compare with').value).toBe('coach:Rival');
		expect(hasText('Rival', byLabel('Average base stats compared'))).toBe(true);
		part('Rankings');
		expect(hasText('Garchomp', byLabel('Ranked by Spe'))).toBe(true);
		part('Types');
		expect(hasText('2 weak to Ice', byLabel('Types compared'))).toBe(true);
		part('Moves');
		await waitFor(() => expect(hasText('Pelipper', byLabel('Hazards'))).toBe(true));
	});

	it('never compares a side with itself', async () => {
		await openDraft();
		open('Compare');
		select(byLabel<HTMLSelectElement>('Draft to compare with'), 'coach:Liam');
		const ids = (label: string) => [...byLabel<HTMLSelectElement>(label).options].map((o) => o.value);
		expect(ids('Draft to show')).not.toContain('coach:Liam');
		expect(ids('Draft to compare with')).not.toContain('roster');
	});

	it('shows no draft views outside Draft Mode', async () => {
		resetStore();
		await renderApp();
		expect(allByLabel('Team views')).toEqual([]);
	});
});

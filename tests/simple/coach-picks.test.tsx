import { beforeEach, expect, it } from 'vitest';
import { defaultSettings, newRosterEntry, startDraft, suggestions } from '@/lib/draft/draft';
import type { League } from '@/lib/draft/types';
import { emptyLibrary } from '@/lib/model';
import { useStore } from '@/lib/store';
import { resetStore } from '../helpers/env';

const league: League = {
	source: { kind: 'drafteon', leagueId: 'lea_x', url: 'https://drafteon.com/leagues/lea_x/draftpool' },
	title: 'League',
	syncedAt: 0,
	tiers: [
		{ species: 'Garchomp', points: 17 },
		{ species: 'Kingdra', points: 9 },
		{ species: 'Pelipper', points: 5 },
	],
	banned: [],
	complexBans: [],
	coaches: [
		{ name: 'Liam', picks: [{ species: 'Kingdra' }, { species: 'Pelipper' }] },
		{ name: 'Rival', picks: [{ species: 'Garchomp' }] },
	],
	you: 'Liam',
	budget: { points: [{ value: 95, where: 'x' }], picks: [{ value: 11, where: 'x' }] },
	rules: { format: 'gen9championsou', level: 50, custom: [], enforced: [], notEnforced: [] },
	unmatched: [],
};

const settings = defaultSettings(league);
const confirm = (...args: Parameters<ReturnType<typeof useStore.getState>['confirmDraft']>) => useStore.getState().confirmDraft(...args);
const saved = () => useStore.getState().library.draft!;
const roster = () => saved().roster.map((r) => r.species);

beforeEach(() => resetStore(emptyLibrary()));

it("puts your coach's picks on the roster on import", () => {
	confirm(league, settings);
	expect(settings.coach).toBe('Liam');
	expect(roster()).toEqual(['Kingdra', 'Pelipper']);
});

it("keeps planned picks and suggests the league's on a roster for that league", () => {
	resetStore({ ...emptyLibrary(), draft: { ...startDraft(league, settings), roster: ['Scizor', 'Kingdra'].map(newRosterEntry) } });
	confirm({ ...league }, settings);
	expect(roster()).toEqual(['Scizor', 'Kingdra']);
	expect(suggestions(saved()).map((x) => x.species)).toEqual(['Pelipper']);
});

it('adds picks the points budget no longer covers', () => {
	confirm(league, { ...settings, points: 10 });
	expect(roster()).toEqual(['Kingdra', 'Pelipper']);
});

it('leaves a released pick off when only other settings change', () => {
	confirm(league, settings);
	useStore.getState().releasePick(saved().roster[0].uid);
	confirm(saved().league, { ...saved().settings, points: 100 });
	expect(roster()).toEqual(['Pelipper']);
});

it('adds nothing for someone who is not a coach', () => {
	confirm(league, { ...settings, coach: null });
	expect(roster()).toEqual([]);
});

it('leaves the roster alone when the same league is read again, and suggests the changes', () => {
	confirm(league, settings);
	const traded = { ...league, coaches: [{ name: 'Liam', picks: [{ species: 'Kingdra' }, { species: 'Garchomp' }] }, { name: 'Rival', picks: [] }] };
	confirm(traded, saved().settings);
	expect(roster()).toEqual(['Kingdra', 'Pelipper']);
	expect(suggestions(saved()).map((s) => s.message)).toEqual([
		'Drafteon no longer has Pelipper on your team. Release it from your roster?',
		'Drafteon has Garchomp on your team. Add it to your roster?',
	]);
	expect(useStore.getState().inspector).toBe('draftSync');
});

it('fills the roster for a different league', () => {
	confirm(league, settings);
	const other: League = { ...league, source: { kind: 'drafteon', leagueId: 'lea_y', url: '' }, coaches: [{ name: 'Liam', picks: [{ species: 'Garchomp' }] }] };
	confirm(other, saved().settings);
	expect(roster()).toEqual(['Kingdra', 'Pelipper', 'Garchomp']);
});

it('stops suggesting a release once the pick is back on your team', () => {
	confirm(league, settings);
	confirm({ ...league, coaches: [{ name: 'Liam', picks: [{ species: 'Kingdra' }] }, league.coaches[1]] }, saved().settings);
	expect(saved().roster.find((r) => r.species === 'Pelipper')?.dropped).toBe(true);
	confirm({ ...league }, saved().settings);
	expect(suggestions(saved())).toEqual([]);
});

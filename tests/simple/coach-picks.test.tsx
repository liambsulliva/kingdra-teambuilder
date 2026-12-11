import { expect, it } from 'vitest';
import { DraftSetupDialog } from '@/components/draft/DraftDialogs';
import { defaultSettings, newRosterEntry, startDraft } from '@/lib/draft/draft';
import type { League } from '@/lib/draft/types';
import { emptyLibrary } from '@/lib/model';
import { useStore } from '@/lib/store';
import { resetStore } from '../helpers/env';
import { button, click, flush, hasText, render } from '../helpers/render';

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

/** Opens setup on a saved draft with these picks on the roster. */
function openSetup(roster: string[]) {
	resetStore({ ...emptyLibrary(), draft: { ...startDraft(league, defaultSettings(league)), roster: roster.map(newRosterEntry) } });
	useStore.setState({ dialog: 'draftSetup' });
	render(<DraftSetupDialog />);
	return flush();
}
const checkbox = () => document.querySelector<HTMLInputElement>('input[type=checkbox]')!;
const roster = () => useStore.getState().library.draft!.roster.map((r) => r.species);

it("puts your coach's picks on an empty roster", async () => {
	await openSetup([]);
	expect(hasText('Add 2 picks to my roster')).toBe(true);
	expect(checkbox().checked).toBe(true);
	click(button('Save'));
	await flush();
	expect(roster()).toEqual(['Kingdra', 'Pelipper']);
});

it('leaves a roster that has picks alone unless you ask', async () => {
	await openSetup(['Kingdra']);
	expect(hasText('Add 1 pick to my roster')).toBe(true);
	expect(checkbox().checked).toBe(false);
	click(checkbox());
	click(button('Save'));
	await flush();
	expect(roster()).toEqual(['Kingdra', 'Pelipper']);
});

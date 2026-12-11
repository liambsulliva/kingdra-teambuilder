import { act, createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { DragEndEvent } from '@dnd-kit/core';
import { defaultSettings, newRosterEntry, startDraft } from '@/lib/draft/draft';
import type { League } from '@/lib/draft/types';
import type { DragData, DropTarget } from '@/lib/drag';
import { emptyLibrary, newSet } from '@/lib/model';
import { useStore } from '@/lib/store';
import { resetStore, viewport } from '../helpers/env';
import { button, byLabel, click, renderApp, waitFor } from '../helpers/render';

// jsdom has no layout, so dnd-kit can't find drop targets: DragLayer's handlers are driven directly, as in flows-drag
const dnd = vi.hoisted(() => ({ props: null as null | Record<string, (e: unknown) => void> }));
vi.mock('@dnd-kit/core', async (importOriginal) => {
	const actual = await importOriginal<typeof import('@dnd-kit/core')>();
	return {
		...actual,
		DndContext: (props: Record<string, unknown>) => {
			dnd.props = props as never;
			return createElement(actual.DndContext, props as never);
		},
	};
});

const FORMAT = 'gen9championsnatdexdraft';
const MINE = ['Kingdra', 'Muk', 'Tinkaton'];
const league: League = {
	source: { kind: 'file', name: 'league.xlsx' },
	title: 'League',
	syncedAt: 0,
	tiers: [...MINE, 'Garchomp'].map((species) => ({ species, points: 10 })),
	banned: [],
	complexBans: [],
	coaches: [
		{ name: 'Liam', picks: MINE.map((species) => ({ species })) },
		{ name: 'Rival', picks: [{ species: 'Garchomp' }] },
	],
	you: 'Liam',
	budget: { points: [{ value: 110, where: 'x' }], picks: [{ value: 12, where: 'x' }] },
	rules: { format: FORMAT, level: 50, custom: [], enforced: [], notEnforced: [] },
	unmatched: [],
};

const s = () => useStore.getState();
const roster = () => s().library.draft!.roster;
const party = () => s().library.teams.find((t) => t.id === s().openTeamId)!.members.map((m) => m.species);
const entry = (species: string) => roster().find((r) => r.species === species)!;
const pick = (species: string): DragData => ({ kind: 'candidate', species, entry: entry(species)?.uid });

/** Start a drag, pass over the target, and release there. */
function drop(drag: DragData, over: DropTarget) {
	const active = { id: 'drag', data: { current: drag } };
	const target = over ? { id: 'over', data: { current: over } } : null;
	act(() => dnd.props!.onDragStart({ active }));
	act(() => dnd.props!.onDragOver({ active, over: target }));
	act(() =>
		dnd.props!.onDragEnd({ active, over: target, delta: { x: 40, y: 0 }, activatorEvent: new MouseEvent('pointerdown', { clientX: 100, clientY: 100 }) } as unknown as DragEndEvent)
	);
}

/** Draft Mode on the Roster tab, with Kingdra already on the open team. */
async function openRosterTab() {
	Object.assign(viewport, { mobile: false, merged: false });
	const d = { ...startDraft(league, defaultSettings(league)), roster: MINE.map(newRosterEntry) };
	d.teams[0].members.push(newSet('Kingdra'));
	const library = { ...emptyLibrary(), draft: d };
	resetStore(library);
	s().setDraftMode(true);
	localStorage.setItem('kingdra.library.v2', JSON.stringify(library));
	await renderApp();
	await waitFor(() => byLabel('Team views'));
	click(button('Roster', byLabel('Team views')));
	expect(dnd.props).toBeTruthy();
}

describe('dragging a Roster tab row', () => {
	it('makes your roster rows draggable', async () => {
		await openRosterTab();
		const rows = [...document.querySelectorAll('[aria-roledescription="draggable pick"]')].map((row) => row.getAttribute('aria-label'));
		expect(rows).toEqual(MINE);
	});

	it('adds the pick at the party slot it lands on', async () => {
		await openRosterTab();
		drop(pick('Muk'), { kind: 'party', index: 0 });
		expect(party()).toEqual(['Muk', 'Kingdra']);
		expect(roster()).toHaveLength(3);
		expect(s().draftView).toBe('roster');
	});

	it("refuses a species the roster doesn't allow on a team", async () => {
		await openRosterTab();
		drop({ kind: 'candidate', species: 'Garchomp' }, { kind: 'party', index: 1 });
		expect(party()).toEqual(['Kingdra']);
		expect(s().toasts.at(-1)?.message).toMatch(/Garchomp/);
	});

	it('releases a pick dropped on nothing', async () => {
		await openRosterTab();
		drop(pick('Muk'), undefined);
		expect(roster().map((r) => r.species)).toEqual(['Kingdra', 'Tinkaton']);
		expect(s().dialog).toBeNull();
	});

	it('asks first when a team uses the pick', async () => {
		await openRosterTab();
		drop(pick('Kingdra'), undefined);
		expect(roster()).toHaveLength(3);
		expect(s().dialog).toBe('releasePick');
		expect(s().pendingRelease).toBe(entry('Kingdra').uid);
	});

	it("leaves a suggestion that isn't a roster pick alone when dropped on nothing", async () => {
		await openRosterTab();
		drop({ kind: 'candidate', species: 'Muk' }, undefined);
		expect(roster()).toHaveLength(3);
	});
});

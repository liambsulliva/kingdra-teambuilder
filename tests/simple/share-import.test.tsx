import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	emptyLibrary,
	newSet,
	newTeam,
	type Library,
	type Team,
} from '@/lib/model';
import { savedLibrary, useStore } from '@/lib/store';
import type { Draft, League } from '@/lib/draft/types';
import { deleteCloudLibrary, usePersistence } from '@/lib/hooks';
import {
	auth,
	fetchCalls,
	mockApi,
	resetEnv,
	seedLocalLibrary,
	setAuth,
} from '../helpers/env';
import { flush, render, unmountAll, wait } from '../helpers/render';

const SLUG = 'q7Rk2mXw9B';
const store = () => useStore.getState();
const names = (teams: Team[]) => teams.map(({ name }) => name);
const lastToast = () => store().toasts.at(-1);
const puts = () =>
	fetchCalls
		.filter(({ method }) => method === 'PUT')
		.map(({ body }) => (body as { library: Library }).library);

const rain = newTeam({
	name: 'Rain Room',
	members: [newSet('Kingdra', { name: 'Regis' }), newSet('Zapdos')],
});
const account = (): Library => ({
	...emptyLibrary(),
	teams: [newTeam({ name: 'Account team' })],
});
const share = () => ({ slug: SLUG, team: rain, updatedAt: 1 });

const Probe = () => {
	usePersistence();
	return null;
};
const mount = async () => {
	const mounted = render(<Probe />);
	await flush();
	return mounted;
};
const visit = (query: string) => window.history.replaceState(null, '', query);

const setup = () => {
	useStore.setState({ hydrated: false });
	visit(`/?import=${SLUG}`);
	mockApi({ [`/api/shares/${SLUG}`]: share });
};

beforeEach(setup);
afterEach(() => visit('/'));

describe('opening a shared team in the app', () => {
	it('adds it to a guest with new ids, opens it and clears the URL', async () => {
		visit(`/?a=1&import=${SLUG}#top`);
		await mount();
		const added = store().library.teams.at(-1)!;
		expect(names(store().library.teams)).toEqual(['Team 1', 'Rain Room']);
		expect(store().openTeamId).toBe(added.id);
		expect(added.id).not.toBe(rain.id);
		expect(added.members.map(({ uid }) => uid)).not.toEqual(
			rain.members.map(({ uid }) => uid)
		);
		expect(added.members[0]).toMatchObject({
			species: 'Kingdra',
			name: 'Regis',
		});
		expect(lastToast()).toMatchObject({
			kind: 'success',
			message: 'Added Rain Room to your teams',
		});
		expect(window.location.href).toMatch(/\/\?a=1#top$/);
		await wait(300);
		expect(localStorage.getItem('kingdra.library.v2')).toContain('Rain Room');
	});

	it('says so when the link is gone, and asks for nothing with a malformed slug or none', async () => {
		mockApi({
			[`/api/shares/${SLUG}`]: () => new Response('{}', { status: 404 }),
		});
		const { unmount } = await mount();
		expect(lastToast()).toMatchObject({
			kind: 'error',
			message: 'That link no longer works',
		});
		expect(names(store().library.teams)).toEqual(['Team 1']);
		expect(window.location.search).toBe('');
		unmount();

		visit('/?import=../library');
		fetchCalls.length = 0;
		const malformed = await mount();
		expect(lastToast()?.message).toBe('That link no longer works');
		expect(fetchCalls).toHaveLength(0);
		malformed.unmount();

		visit('/');
		await mount();
		expect(fetchCalls).toHaveLength(0);
	});

	it('keeps the slug when the request fails, so a reload tries again', async () => {
		mockApi({
			[`/api/shares/${SLUG}`]: () => Promise.reject(new Error('offline')),
		});
		const { unmount } = await mount();
		expect(lastToast()?.message).toBe("Couldn't load the shared team");
		expect(window.location.search).toBe(`?import=${SLUG}`);
		unmount();

		mockApi({ [`/api/shares/${SLUG}`]: share });
		await mount();
		expect(names(store().library.teams)).toContain('Rain Room');
	});

	it('waits for the account to load, then saves the team with it', async () => {
		let answer = () => {};
		const loading = new Promise<void>((resolve) => (answer = resolve));
		const library = account();
		mockApi({
			'/api/library': async (_url, init) => {
				if (init?.method === 'PUT') return {};
				await loading;
				return { library };
			},
		});
		auth.isSignedIn = true;
		await mount();
		expect(names(store().library.teams)).not.toContain('Rain Room');
		answer();
		await flush();
		expect(names(store().library.teams)).toEqual(['Account team', 'Rain Room']);
		await wait(900);
		expect(puts()).toHaveLength(1);
		expect(names(puts()[0].teams)).toEqual(['Account team', 'Rain Room']);
	});

	it('adds it once when a guest turns out to be signed in', async () => {
		const library = account();
		mockApi({
			'/api/library': (_url, init) =>
				init?.method === 'PUT' ? {} : { library },
		});
		auth.isLoaded = false;
		const { rerender } = await mount();
		expect(names(store().library.teams)).toContain('Rain Room');
		Object.assign(auth, { isLoaded: true, isSignedIn: true });
		rerender(<Probe />);
		await flush();
		expect(names(store().library.teams)).toEqual(['Account team', 'Rain Room']);
		expect(names(puts().at(-1)!.teams)).toEqual(['Account team', 'Rain Room']);
	});

	it('adds nothing when the account fails to load', async () => {
		mockApi({ '/api/library': () => new Response('{}', { status: 500 }) });
		auth.isSignedIn = true;
		await mount();
		expect(names(store().library.teams)).not.toContain('Rain Room');
		expect(window.location.search).toBe(`?import=${SLUG}`);
		await wait(900);
		expect(puts()).toHaveLength(0);
	});

	it('leaves Draft Mode so the whole team lands in the library, and keeps the draft', async () => {
		const league: League = {
			source: { kind: 'file', name: 'league.xlsx' },
			title: 'League',
			syncedAt: 0,
			tiers: [{ species: 'Garchomp', points: 17 }],
			banned: [],
			complexBans: [],
			coaches: [{ name: 'Me', picks: [] }],
			budget: { points: [], picks: [] },
			rules: {
				format: 'gen9championsou',
				level: 50,
				custom: [],
				enforced: [],
				notEnforced: [],
			},
			unmatched: [],
		};
		const draft: Draft = {
			league,
			settings: {
				format: 'gen9championsou',
				points: 95,
				picks: 11,
				coach: 'Me',
			},
			roster: [],
			teams: [newTeam({ name: 'Week 1' })],
			openTeamId: '',
			dismissed: {},
		};
		seedLocalLibrary({ ...emptyLibrary(), draft });
		localStorage.setItem('kingdra.draftMode', 'on');
		await mount();
		const saved = savedLibrary(store());
		expect(store().draftMode).toBe(false);
		expect(saved.teams.at(-1)!.members).toHaveLength(2);
		expect(names(saved.draft!.teams)).toEqual(['Week 1']);
	});

	describe('while account saving is paused for a deletion', () => {
		let arrive: () => void;
		let undo: () => Promise<void>;

		const pause = async () => {
			auth.isSignedIn = true;
			mockApi({
				'/api/library': () => ({ library: account() }),
				[`/api/shares/${SLUG}`]: () =>
					new Promise((resolve) => (arrive = () => resolve(share()))),
			});
			await mount();
			await act(async () => void (undo = await deleteCloudLibrary()));
			fetchCalls.length = 0;
		};

		beforeEach(pause);

		it('adds and saves the team once when it arrives before or after the undo', async () => {
			for (const when of ['before', 'after']) {
				if (when === 'before') {
					arrive();
					await flush();
					expect(names(store().library.teams)).toEqual(['Account team']);
					expect(window.location.search).toContain(SLUG);
				}
				await act(() => undo());
				arrive();
				await flush();
				expect(names(store().library.teams), when).toEqual([
					'Account team',
					'Rain Room',
				]);
				await wait(900);
				expect(names(puts().at(-1)!.teams), when).toContain('Rain Room');
				if (when === 'after') break;
				unmountAll();
				resetEnv();
				setup();
				await pause();
			}
		});

		it('adds the team to the guest library once the account is gone', async () => {
			arrive();
			await flush();
			act(() => setAuth({ isSignedIn: false }));
			await flush();
			expect(names(store().library.teams)).toContain('Rain Room');
			expect(puts()).toHaveLength(0);
		});
	});
});

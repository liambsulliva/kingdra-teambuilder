import { beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import {
	emptyLibrary,
	newSet,
	newTeam,
	type Library,
	type Team,
} from '@/lib/model';
import { teamHash, type ShareLink } from '@/lib/share';
import { deleteCloudLibrary } from '@/lib/hooks';
import { useStore } from '@/lib/store';
import { MOCK } from '../helpers/authMock';
import {
	auth,
	clipboard,
	fetchCalls,
	mockApi,
	resetEnv,
	seedLocalLibrary,
	setAuth,
} from '../helpers/env';
import {
	button,
	byLabel,
	byName,
	click,
	flush,
	hasText,
	openDialog,
	queryButton,
	queryByLabel,
	renderApp,
	type,
	unmountAll,
	wait,
} from '../helpers/render';

const DAY = 86_400_000;
const store = () => useStore.getState();
const dialog = () => openDialog()!;
const says = (text: string | RegExp) => hasText(text, dialog());
const lastToast = () => store().toasts.at(-1);
const calls = (method: string, path: string) =>
	fetchCalls.filter(
		(call) => call.method === method && call.url.includes(path)
	);
const fails = (status: number) => new Response('{}', { status });

let links: ShareLink[];
let answer: { status?: number; isOffline?: boolean };
let library: Library;

const linkFor = (team: Team, slug: string, extra = {}): ShareLink => ({
	slug,
	teamId: team.id,
	updatedAt: Date.now(),
	hash: teamHash(team),
	...extra,
});

const shares = (url: URL, init?: RequestInit) => {
	const method = init?.method ?? 'GET';
	if (method === 'GET') return { links };
	if (answer.isOffline) throw new Error('offline');
	if (answer.status) return fails(answer.status);
	const slug = url.pathname.split('/').at(-1)!;
	if (method === 'DELETE') {
		links = links.filter((link) => link.slug !== slug);
		return new Response(null, { status: 204 });
	}
	const { team } = JSON.parse(String(init?.body)) as { team: Team };
	if (method === 'PUT') {
		links = links.map((link) =>
			link.slug === slug ? linkFor(team, slug) : link
		);
		return { link: links.find((link) => link.slug === slug) };
	}
	const existing = links.find((link) => link.teamId === team.id);
	if (existing && auth.isSignedIn) return { link: existing };
	const link = linkFor(
		team,
		`slug${String(links.length).padStart(6, '0')}`,
		auth.isSignedIn ? {} : { expiresAt: Date.now() + 30 * DAY }
	);
	links = [...links, link];
	return { link };
};

const edit = () =>
	act(() => {
		const [member] = store().library.teams[0].members;
		store().updateSet(member.uid, { item: 'Life Orb' });
	});
const share = async () => {
	await click(byLabel('Share team'));
	await flush();
};
const press = async (name: string) => {
	await click(button(name, dialog()));
	await flush();
};

const setup = () => {
	links = [];
	answer = {};
	library = {
		...emptyLibrary(),
		teams: [
			newTeam({ name: 'Rain Room', members: [newSet('Kingdra')] }),
			newTeam({ name: 'Sun', members: [newSet('Torkoal')] }),
		],
	};
	mockApi({
		'/api/shares': shares,
		'/api/library': (_url, init) => (init?.method === 'PUT' ? {} : { library }),
	});
};
/** Starts again inside one test, as the hooks do between tests. */
const startOver = () => {
	unmountAll();
	document.body.innerHTML = '';
	resetEnv();
	setup();
};

beforeEach(setup);

describe('sharing from an account', () => {
	beforeEach(() => {
		auth.isSignedIn = true;
	});

	it('creates and copies a link, once the account is under its limit', async () => {
		await renderApp();
		await share();
		expect(says('Guest links')).toBe(false);
		answer = { status: 409 };
		await press('Create link');
		expect(says("You've reached the limit of 100 links")).toBe(true);
		answer = {};
		await press('Create link');
		const { slug } = links[0];
		expect(says(new RegExp(`/t/${slug}`))).toBe(true);
		expect(queryButton('Update link', dialog())).toBeNull();
		await press('Copy link');
		expect(clipboard.text).toBe(`${window.location.origin}/t/${slug}`);
		expect(queryButton('Copied', dialog())).toBeTruthy();
	});

	it('updates the same link, then asks before stopping it', async () => {
		links = [linkFor(library.teams[0], 'slugAAAAAA')];
		await renderApp();
		edit();
		await share();
		expect(says(/Shows your version from/)).toBe(true);
		// undoing the edit drops the button again
		act(() => store().updateSet(library.teams[0].members[0].uid, { item: '' }));
		expect(queryButton('Update link', dialog())).toBeNull();
		edit();
		await press('Update link');
		expect(says('Updated')).toBe(true);
		expect(links.map(({ slug }) => slug)).toEqual(['slugAAAAAA']);
		expect(links[0].hash).toBe(teamHash(store().library.teams[0]));
		await press('Stop sharing');
		expect(links).toHaveLength(1);
		await press('Stop sharing');
		expect(links).toHaveLength(0);
		expect(openDialog()).toBeNull();
		expect(lastToast()?.message).toBe('Stopped sharing Rain Room');
	});

	it('never saves the library to create, update or stop a link', async () => {
		await renderApp();
		const before = store().library;
		await share();
		await press('Create link');
		// an older hash makes the link look out of date without editing the team
		act(() => store().putShareLink({ ...links[0], hash: 'old' }));
		await press('Update link');
		await press('Stop sharing');
		await press('Stop sharing');
		expect(fetchCalls.map(({ method }) => method)).toEqual(
			expect.arrayContaining(['POST', 'PUT', 'DELETE'])
		);
		expect(store().library).toBe(before);
		await wait(900);
		expect(calls('PUT', '/api/library')).toHaveLength(0);
	});

	it('keeps the link after a failed update', async () => {
		const failures = [
			[{ isOffline: true }, "Couldn't update the link"],
			[{ status: 429 }, 'Too many requests, try again later'],
			[{ status: 401 }, 'Your session has expired, sign in again'],
		] as const;
		for (const [failure, message] of failures) {
			startOver();
			auth.isSignedIn = true;
			links = [linkFor(library.teams[0], 'slugAAAAAA')];
			await renderApp();
			edit();
			await share();
			answer = failure;
			await press('Update link');
			expect(says(message), message).toBe(true);
			expect(says(/slugAAAAAA/), message).toBe(true);
			expect(button('Update link', dialog()).disabled, message).toBe(false);
		}
	});

	it('offers a new link when another device stopped this one', async () => {
		links = [linkFor(library.teams[0], 'slugAAAAAA')];
		await renderApp();
		edit();
		await share();
		answer = { status: 404 };
		await press('Update link');
		expect(says('This link was stopped on another device')).toBe(true);
		answer = {};
		links = [];
		await press('Create link');
		expect(links).toHaveLength(1);
		expect(says(/\/t\/slug000000/)).toBe(true);
	});

	it('forgets an error that arrives after the dialog closes', async () => {
		let refuse = () => {};
		mockApi({
			'/api/shares': (_url, init) =>
				init?.method === 'POST'
					? new Promise((resolve) => (refuse = () => resolve(fails(500))))
					: { links },
		});
		await renderApp();
		await share();
		await press('Create link');
		await click(byLabel('Close', dialog()));
		refuse();
		await flush();
		await share();
		expect(says("Couldn't create the link")).toBe(false);
		expect(button('Create link', dialog()).disabled).toBe(false);
	});

	it('stops the link before it deletes a shared team', async () => {
		links = [linkFor(library.teams[0], 'slugAAAAAA')];
		await renderApp();
		await click(byLabel('Delete team'));
		await flush();
		expect(says('Its link will stop working too.')).toBe(true);
		answer = { isOffline: true };
		await press('Delete');
		expect(store().library.teams).toHaveLength(2);
		expect(lastToast()?.message).toBe(
			"Couldn't stop the link, so Rain Room wasn't deleted"
		);
		answer = {};
		await click(byLabel('Delete team'));
		await flush();
		await press('Delete');
		expect(links).toHaveLength(0);
		expect(store().library.teams.map(({ name }) => name)).toEqual(['Sun']);
	});

	it('marks a shared team that is closed, and asks for the links again when a deleted account is kept after all', async () => {
		links = [linkFor(library.teams[1], 'slugBBBBBB')];
		await renderApp();
		expect(hasText('Shared', byName(/Open Sun/))).toBe(true);
		let undo = async () => {};
		await act(async () => void (undo = await deleteCloudLibrary()));
		links = [];
		await act(() => undo());
		await flush();
		expect(hasText('Shared', byName(/Open Sun/))).toBe(false);
	});

	it('never stops the link of the last team, which cannot be deleted', async () => {
		library.teams = library.teams.slice(0, 1);
		links = [linkFor(library.teams[0], 'slugAAAAAA')];
		await renderApp();
		await click(byLabel('Delete team'));
		await click(button('Delete?'));
		await flush();
		expect(links).toHaveLength(1);
		expect(store().library.teams).toHaveLength(1);
	});

	it('checks for a link before deleting when the list never loaded', async () => {
		links = [linkFor(library.teams[0], 'slugAAAAAA')];
		let isDown = true;
		mockApi({
			'/api/shares': (url, init) => (isDown ? fails(500) : shares(url, init)),
		});
		await renderApp();
		await click(byLabel('Delete team'));
		await flush();
		expect(lastToast()?.kind).toBe('error');
		expect(queryButton('Delete?')).toBeNull();
		isDown = false;
		await click(byLabel('Delete team'));
		await flush();
		expect(says('Its link will stop working too.')).toBe(true);
	});
});

describe('sharing as a guest', () => {
	beforeEach(() => seedLocalLibrary(library));

	it('explains an empty team', async () => {
		seedLocalLibrary(emptyLibrary());
		await renderApp();
		await share();
		expect(openDialog()).toBeNull();
		expect(lastToast()?.message).toBe('This team has no Pokémon to share');
	});

	it('remembers the link, and makes a new one once the team changes', async () => {
		const first = await renderApp();
		await share();
		expect(
			says("Guest links last 30 days and can't be changed or removed.")
		).toBe(true);
		await press('Create link');
		expect(says(/Expires/)).toBe(true);
		expect(queryButton('Stop sharing', dialog())).toBeNull();
		first.unmount();

		await renderApp();
		await share();
		expect(says(/\/t\/slug000000/)).toBe(true);
		edit();
		expect(says(/Shows your old version until/)).toBe(true);
		await press('Create new link');
		expect(says(/\/t\/slug000001/)).toBe(true);
		expect(calls('PUT', '/api/shares')).toHaveLength(0);
	});

	it('gives the same expiry day as the public page, which uses UTC, and forgets an expired link', async () => {
		const expiresAt = Date.UTC(new Date().getFullYear() + 1, 0, 15, 2);
		const link = linkFor(library.teams[0], 'slugAAAAAA', { expiresAt });
		localStorage.setItem('kingdra.guestLinks', JSON.stringify([link]));
		await renderApp();
		await share();
		expect(says('Expires Jan 15')).toBe(true);

		startOver();
		seedLocalLibrary(library);
		const old = linkFor(library.teams[0], 'slugAAAAAA', { expiresAt: 1 });
		localStorage.setItem('kingdra.guestLinks', JSON.stringify([old]));
		await renderApp();
		await share();
		expect(queryButton('Create link', dialog())).toBeTruthy();
	});

	it('deletes a team as before, without asking the server', async () => {
		await renderApp();
		await share();
		await press('Create link');
		await click(byLabel('Close', dialog()));
		fetchCalls.length = 0;
		await click(byLabel('Delete team'));
		await click(button('Delete?'));
		expect(store().library.teams).toHaveLength(1);
		expect(calls('DELETE', '/api/shares')).toHaveLength(0);
	});

	it('opens the sign-in dialog in its place, then shares from the account', async () => {
		await renderApp();
		await share();
		await press('Sign in to manage links');
		expect(document.querySelectorAll('dialog[open]')).toHaveLength(1);
		const [email, password] = dialog().querySelectorAll('input');
		expect(document.activeElement).toBe(email);
		type(email, MOCK.email);
		type(password, MOCK.password);
		await press('Sign in');
		await wait(50);
		expect(byLabel('Account')).toBeTruthy();
		expect(openDialog()).toBeNull();
		await share();
		expect(says('Guest links')).toBe(false);
		expect(queryButton('Sign in to manage links', dialog())).toBeNull();
	});

	it('leaves sign-in closed after another tab signs in and out', async () => {
		await renderApp();
		await share();
		await press('Sign in to manage links');
		act(() => setAuth({ isSignedIn: true }));
		await flush();
		expect(openDialog()).toBeNull();
		act(() => setAuth({ isSignedIn: false }));
		await flush();
		expect(queryByLabel('Sign in to sync your teams')).toBeTruthy();
		expect(openDialog()).toBeNull();
	});

	it('offers no sign-in when Clerk cannot load', async () => {
		auth.failed = true;
		await renderApp();
		await share();
		expect(queryButton('Create link', dialog())).toBeTruthy();
		expect(queryButton('Sign in to manage links', dialog())).toBeNull();
	});
});

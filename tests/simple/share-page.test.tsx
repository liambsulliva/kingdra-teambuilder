import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Page, { generateMetadata } from '@/app/t/[slug]/page';
import NotFound from '@/app/t/[slug]/not-found';
import MemberSprite from '@/components/share/page/MemberSprite';
import { newSet, newTeam, statTable, type Team } from '@/lib/model';
import type { SharedTeam } from '@/lib/share';
import { exportTeam } from '@/lib/showdown';
import { useStore } from '@/lib/store';
import { clipboard } from '../helpers/env';
import {
	button,
	byLabel,
	click,
	flush,
	hasText,
	openDialog,
	render,
	waitFor,
} from '../helpers/render';

const shares = new Map<string, SharedTeam>();
vi.mock('@/lib/shareStore', () => ({
	getShare: async (slug: string) => shares.get(slug) ?? null,
}));

vi.mock('next/link', () => ({
	default: ({ href, className, children }: React.ComponentProps<'a'>) => (
		<a href={href} className={className}>
			{children}
		</a>
	),
}));

const SLUG = 'abcDEF1234';
const props = (slug = SLUG) => ({ params: Promise.resolve({ slug }) });

const share = (team: Team, extra: Partial<SharedTeam> = {}) =>
	shares.set(SLUG, { slug: SLUG, team, updatedAt: 1, ...extra });

const open = async () => render(await Page(props()));

const kingdra = newSet('Kingdra', {
	uid: 'a',
	name: 'Admiral',
	item: 'Life Orb',
	ability: 'Swift Swim',
	nature: 'Modest',
	teraType: 'Dragon',
	evs: { ...statTable(0), spa: 252, spe: 252, def: 4 },
	ivs: { ...statTable(31), atk: 0 },
	moves: ['Draco Meteor', 'Hydro Pump', 'Hurricane', 'Ice Beam'],
});
const others = ['Pelipper', 'Barraskewda', 'Raging Bolt', 'Great Tusk'].map(
	(species) => newSet(species, { uid: species, moves: ['Protect'] })
);
const scizor = newSet('Scizor', { uid: 'f', level: 50 });
const full = newTeam({ name: 'Rain', members: [kingdra, ...others, scizor] });

/** The set of one member, label by label. */
const setOf = (name: string) => {
	const article = [...document.querySelectorAll('article')].find(
		(el) => el.querySelector('h2')?.textContent === name
	);
	const rows = [...(article?.querySelectorAll('dl > div') ?? [])];
	return Object.fromEntries(
		rows.flatMap((row) => {
			const label = row.querySelector('dt')?.textContent;
			return label ? [[label, row.querySelector('dd')?.textContent]] : [];
		})
	);
};

beforeEach(() => shares.clear());

describe('shared team page', () => {
	it('shows a full competitive team', async () => {
		share(full);
		await open();
		expect(document.querySelector('h1')?.textContent).toBe('Rain');
		expect(hasText('Gen 9 - OU')).toBe(true);
		expect(document.querySelectorAll('article')).toHaveLength(6);
		const set = setOf('Admiral');
		expect(set).toMatchObject({
			Item: 'Life Orb',
			Ability: 'Swift Swim',
			Tera: 'Dragon',
			Nature: 'Modest +SpA −Atk',
			IVs: '0 Atk',
		});
		expect(set.Moves).toContain('DragonDraco Meteor');
		expect(set.EVs).toContain('252 SpA');
		expect(set).not.toHaveProperty('Level');
		expect(setOf('Scizor')).toMatchObject({ Level: '50', Item: 'No item' });
	});

	it('hides the competitive fields of a casual team', async () => {
		share({ ...full, mode: 'casual', format: 'casual' });
		await open();
		expect(hasText('Gen 9 - casual')).toBe(true);
		expect(Object.keys(setOf('Admiral'))).toEqual(['Item', 'Ability', 'Moves']);
	});

	it('leaves out fields the generation never had', async () => {
		const members = [newSet('Starmie', { moves: ['Surf'] })];
		share(newTeam({ gen: 1, format: 'gen1ou', members }));
		await open();
		expect(Object.keys(setOf('Starmie'))).toEqual(['Moves']);
	});

	it('shows Pokémon and moves from outside the generation, and a move held twice', async () => {
		const error = vi.spyOn(console, 'error');
		const moves = ['Draco Meteor', 'Surf', 'Surf'];
		const members = ['Raging Bolt', 'Raichu-Mega-X', 'Syclant'].map((species) =>
			newSet(species, { uid: species, nature: 'Modest', moves })
		);
		share(newTeam({ gen: 1, format: 'gen1ou', members }));
		await open();
		const types = [...document.querySelectorAll('article')].map(
			(el) => el.querySelector('p.flex')?.textContent
		);
		expect(types).toEqual(['ElectricDragon', 'Electric', 'IceBug']);
		expect(setOf('Syclant').Moves).toBe('DragonDraco MeteorWaterSurfWaterSurf');
		expect(error).not.toHaveBeenCalled();
		error.mockRestore();
	});

	it('copies the team as Showdown text and links to the import', async () => {
		share(full);
		await open();
		click(button(/Copy Showdown text/));
		await flush();
		expect(clipboard.text).toBe(exportTeam(full));
		const status = document.querySelector('[role=status]');
		expect(status?.textContent).toBe('Copied');
		expect(status?.closest('button')).toBeNull();
		const link = document.querySelector(`a[href="/?import=${SLUG}"]`);
		expect(link?.textContent).toBe('Add to my teams');
	});

	it('says when a guest link expires, and nothing on an account link', async () => {
		share(full);
		const page = await open();
		expect(hasText('Link expires')).toBe(false);
		share(full, { expiresAt: Date.UTC(2027, 0, 14, 12) });
		page.rerender(await Page(props()));
		expect(hasText('Link expires January 14')).toBe(true);
	});

	it('swaps the team for the not-found page once its guest link expires', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: 1000 });
		share(full, { expiresAt: 2000 });
		await open();
		const title = () => document.querySelector('h1')?.textContent;
		expect(title()).toBe('Rain');
		vi.setSystemTime(2000);
		document.dispatchEvent(new Event('visibilitychange'));
		await flush();
		expect(title()).toBe('No team at this link');
		expect(document.querySelectorAll('article')).toHaveLength(0);
		vi.useRealTimers();
	});

	it('shows the not-found page when a cached page opens after the expiry', async () => {
		share(full, { expiresAt: Date.now() - 1 });
		await open();
		expect(hasText('No team at this link')).toBe(true);
		expect(hasText('Admiral')).toBe(false);
	});

	it('lists only the DVs below the maximum', async () => {
		const ivs = { ...statTable(30), atk: 29, spe: 31 };
		const members = [
			newSet('Starmie', { uid: 'a', ivs: statTable(30) }),
			newSet('Tauros', { uid: 'b', ivs }),
		];
		share(newTeam({ gen: 1, format: 'gen1ou', members }));
		await open();
		expect(setOf('Starmie')).not.toHaveProperty('DVs');
		expect(setOf('Tauros').DVs).toBe('14 Atk');
	});

	it('answers a missing slug with the not-found page', async () => {
		await expect(Page(props('nothingZZZ'))).rejects.toMatchObject({
			digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
		});
		localStorage.setItem('kingdra.theme', 'dark');
		render(<NotFound />);
		expect(document.querySelector('h1')?.textContent).toBe(
			'No team at this link'
		);
		expect(document.documentElement.dataset.theme).toBe('dark');
		delete document.documentElement.dataset.theme;
	});

	it('names the team and its species in the metadata, unlisted', async () => {
		share(full);
		const metadata = await generateMetadata(props());
		expect(metadata.title).toBe('Rain - Kingdra');
		expect(metadata.description).toContain('Kingdra, Pelipper');
		expect(metadata.robots).toEqual({ index: false, follow: false });
		expect((await generateMetadata(props('nothingZZZ'))).robots).toEqual({
			index: false,
			follow: false,
		});
	});
});

describe('shared team sprite', () => {
	const sources = { bw: ['/bw.gif', '/still.png'], xy: ['/xy.gif'] };
	const src = () => document.querySelector('img')?.getAttribute('src');

	it("follows the app's saved sprite choice", () => {
		useStore.getState().setSpriteSet('xy');
		render(<MemberSprite sources={sources} />);
		expect(src()).toBe('/xy.gif');
	});

	it('falls back to the next art, then to an empty space', async () => {
		useStore.getState().setSpriteSet('bw');
		render(<MemberSprite sources={sources} />);
		const fail = async () => {
			document.querySelector('img')?.dispatchEvent(new Event('error'));
			await flush();
		};
		expect(src()).toBe('/bw.gif');
		await fail();
		expect(src()).toBe('/still.png');
		await fail();
		expect(document.querySelector('img')).toBeNull();
	});
});

describe('shared team header', () => {
	const sprite = () =>
		document.querySelector('article img')?.getAttribute('src');

	it('has every control the app header has', async () => {
		share(full);
		await open();
		await waitFor(() => button('B/W'));
		expect(hasText('Saved in this browser')).toBe(true);
		for (const label of [/Draft mode/, /fancy animations/, /Theme/, /Sign in/])
			expect(byLabel(label)).toBeTruthy();
	});

	it('redraws the team when the sprite set changes', async () => {
		share(full);
		await open();
		await waitFor(() => button('X/Y'));
		click(button('B/W'));
		const before = sprite();
		click(button('X/Y'));
		expect(sprite()).not.toBe(before);
		click(button('B/W'));
		expect(sprite()).toBe(before);
	});

	it('opens the draft setup and the sign-in dialog', async () => {
		share(full);
		await open();
		await waitFor(() => button('X/Y'));
		click(byLabel(/Draft mode/));
		expect(openDialog()).toBeTruthy();
		act(() => useStore.getState().setDialog(null));
		click(byLabel(/Sign in/));
		expect(openDialog()?.textContent).toContain('Sign in');
	});
});

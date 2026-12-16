import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyLibrary, newSet, newTeam } from '@/lib/model';
import { teamHash } from '@/lib/share';
import { mockApi } from '../helpers/env';

type ShareRecord = { slug: string; ownerId?: string; teamId: string; team: unknown; updatedAt: Date; expiresAt?: Date; deletedAt?: Date };

const server = vi.hoisted(() => ({
	userId: 'user_1' as string | null,
	doc: null as Record<string, unknown> | null,
	updates: [] as unknown[],
	connects: 0,
	shares: [] as ShareRecord[],
	limits: new Map<string, { count: number; expiresAt: Date }>(),
	slugTaken: 0,
	revalidated: [] as string[],
	/** Names of the database calls that fail. */
	broken: new Set<string>(),
}));

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: server.userId }) }));
vi.mock('next/cache', () => ({ revalidatePath: (path: string) => server.revalidated.push(path) }));
const matching = (query: Record<string, unknown>) =>
	server.shares.filter((s) =>
		Object.entries(query).every(([k, v]) => {
			const value = s[k as keyof ShareRecord] ?? null;
			return v && typeof v === 'object' && '$ne' in v ? value !== v.$ne : value === v;
		})
	);
const breakable = (name: string) => {
	if (server.broken.has(name)) throw new Error(`${name} failed`);
};
type ShareUpdate = { $set?: Partial<ShareRecord>; $unset?: object };
const change = (share: ShareRecord, { $set, $unset }: ShareUpdate) => {
	Object.assign(share, $set);
	Object.keys($unset ?? {}).forEach((key) => delete share[key as keyof ShareRecord]);
};
vi.mock('@/lib/db', () => ({
	default: async () => {
		server.connects++;
	},
	User: {
		findOne: () => ({ lean: async () => server.doc }),
		updateOne: async (_q: unknown, update: { $set: Record<string, unknown> }) => {
			const upsertedCount = server.doc ? 0 : 1;
			server.updates.push(update.$set.library);
			server.doc = { ...(server.doc ?? {}), ...update.$set };
			return { upsertedCount };
		},
		deleteOne: async () => {
			breakable('User.deleteOne');
			server.doc = null;
		},
	},
	// Keeps the unique indexes of the real collection: one per slug, one per owner and team.
	Share: {
		findOne: (query: Record<string, unknown>) => ({ lean: async () => matching(query)[0] ?? null }),
		find: (query: Record<string, unknown>) => ({ lean: async () => matching(query) }),
		exists: async (query: Record<string, unknown>) => matching(query)[0] ?? null,
		countDocuments: async (query: Record<string, unknown>) => matching(query).length,
		create: async (fields: ShareRecord) => {
			const isTaken = server.slugTaken-- > 0 || (fields.ownerId && matching({ ownerId: fields.ownerId, teamId: fields.teamId }).length);
			if (isTaken) throw Object.assign(new Error('E11000'), { code: 11000 });
			const share = { ...fields, updatedAt: new Date() };
			server.shares.push(share);
			return share;
		},
		findOneAndUpdate: (query: Record<string, unknown>, update: ShareUpdate) => ({
			lean: async () => {
				const share = matching(query)[0];
				if (!share) return null;
				const before = { ...share };
				change(share, update);
				return before;
			},
		}),
		updateMany: async (query: Record<string, unknown>, update: ShareUpdate) => {
			breakable('Share.updateMany');
			matching(query).forEach((s) => change(s, update));
		},
		deleteMany: async (query: Record<string, unknown>) => {
			const found = matching(query);
			server.shares = server.shares.filter((s) => !found.includes(s));
		},
		findOneAndDelete: (query: Record<string, unknown>) => ({
			lean: async () => {
				const share = matching(query)[0] ?? null;
				server.shares = server.shares.filter((s) => s !== share);
				return share;
			},
		}),
	},
	ShareLimit: {
		findOneAndUpdate: ({ _id }: { _id: string }, update: { $setOnInsert: { expiresAt: Date } }) => ({
			lean: async () => {
				const limit = server.limits.get(_id) ?? { count: 0, ...update.$setOnInsert };
				limit.count++;
				server.limits.set(_id, limit);
				return limit;
			},
		}),
	},
}));

import * as library from '@/app/api/library/route';
import * as roles from '@/app/api/roles/route';
import * as sets from '@/app/api/sets/route';
import * as shares from '@/app/api/shares/route';
import * as share from '@/app/api/shares/[slug]/route';
import * as suggestions from '@/app/api/suggestions/route';
import * as validate from '@/app/api/validate/route';

const req = (url: string, init?: RequestInit) => new Request(`http://localhost${url}`, init);
const put = (body: unknown) => library.PUT(req('/api/library', { method: 'PUT', body: typeof body === 'string' ? body : JSON.stringify(body) }));

beforeEach(() => {
	server.userId = 'user_1';
	server.doc = null;
	server.updates = [];
	server.connects = 0;
	server.shares = [];
	server.limits.clear();
	server.slugTaken = 0;
	server.revalidated = [];
	server.broken.clear();
	vi.stubEnv('CLERK_SECRET_KEY', 'sk_test_secret');
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
});

describe('/api/library', () => {
	it('refuses signed-out requests before touching the database', async () => {
		server.userId = null;
		server.doc = { clerkUserId: 'user_1' };
		expect((await library.GET()).status).toBe(401);
		expect((await put({ library: emptyLibrary() })).status).toBe(401);
		expect((await library.DELETE()).status).toBe(401);
		expect(server.doc).not.toBeNull();
		expect(server.connects).toBe(0);
	});

	it('returns null for a new account, a stored library normalized, and an old account migrated once', async () => {
		expect(await (await library.GET()).json()).toEqual({ library: null });
		server.doc = { clerkUserId: 'user_1' };
		expect(await (await library.GET()).json()).toEqual({ library: null });
		server.doc = { pokemonParty: [] };
		expect(await (await library.GET()).json()).toEqual({ library: null });

		server.doc = { library: { teams: [{ name: 'Stored', members: [{ species: 'Mew', level: 400 }] }] } };
		const { library: lib } = await (await library.GET()).json();
		expect(lib.teams[0].name).toBe('Stored');
		expect(lib.teams[0].members[0].level).toBe(100);
		expect(lib.boxes).toHaveLength(1);

		server.doc = { teamNames: ['Old'], pokemonParty: [[{ name: 'kingdra', id: 230, ability: 'swift-swim', moves: ['surf'] }]] };
		const old = await (await library.GET()).json();
		expect(old.migrated).toBe(true);
		expect(old.library.teams[0]).toMatchObject({ name: 'Old' });
		expect(old.library.teams[0].members[0]).toMatchObject({ species: 'Kingdra', ability: 'Swift Swim', moves: ['Surf'] });

		server.doc = { library: { teams: [{ name: 'New' }] }, teamNames: ['Old'], pokemonParty: [[{ name: 'mew', id: 151 }]] };
		const both = await (await library.GET()).json();
		expect(both.library.teams[0].name).toBe('New');
		expect(both.migrated).toBeUndefined();
	});

	it('rejects bad JSON and a missing library, and saves a normalized one with a fresh timestamp', async () => {
		expect((await put('{not json')).status).toBe(400);
		expect((await put({})).status).toBe(400);
		expect(server.updates).toHaveLength(0);
		const lib = { ...emptyLibrary(), updatedAt: 1, teams: [newTeam({ name: 'Saved', members: [newSet('Mew', { level: 0 })] })] };
		const res = await put({ library: lib });
		expect(res.status).toBe(200);
		const { updatedAt } = await res.json();
		expect(updatedAt).toBeGreaterThan(1);
		expect(server.updates).toHaveLength(1);
		expect((server.doc!.library as typeof lib).teams[0].members[0].level).toBe(100);
	});

	it('deletes the account\'s library, and a new one can be saved after it', async () => {
		server.doc = { clerkUserId: 'user_1', library: { teams: [{ name: 'Stored' }] } };
		const res = await library.DELETE();
		expect(await res.json()).toEqual({ deleted: true });
		expect(server.doc).toBeNull();
		expect(await (await library.GET()).json()).toEqual({ library: null });
		expect((await put({ library: emptyLibrary() })).status).toBe(200);
	});

	// Known issue: `body.library` is read off a null body, so the route throws instead of answering 400.
	it.fails('rejects a JSON null body', async () => {
		expect((await put('null')).status).toBe(400);
	});
});

describe('/api/shares', () => {
	const rain = (patch: object = {}) => newTeam({ id: 'rain', name: 'Rain', members: [newSet('Kingdra', { uid: 'u1' })], ...patch });
	const send = (method: string, body: unknown, headers?: HeadersInit) =>
		req('/api/shares', { method, headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
	const create = (team: unknown = rain(), ip = '203.0.113.7') => shares.POST(send('POST', { team }, { 'x-forwarded-for': ip }));
	const at = (slug: string) => ({ params: Promise.resolve({ slug }) });
	const read = (slug: string) => share.GET(req('/api/shares/x'), at(slug));
	const update = (slug: string, team: unknown = rain()) => share.PUT(send('PUT', { team }), at(slug));
	const remove = (slug: string) => share.DELETE(req('/api/shares/x', { method: 'DELETE' }), at(slug));
	const createLink = async (team?: unknown, ip?: string) => (await (await create(team, ip)).json()).link;

	it("refuses to list, update or delete while signed out, and to change someone else's link or a guest link", async () => {
		const { slug } = await createLink();
		const connects = server.connects;
		server.userId = null;
		expect((await shares.GET()).status).toBe(401);
		expect((await update(slug, rain({ name: 'Sun' }))).status).toBe(401);
		expect((await remove(slug)).status).toBe(401);
		expect(server.connects).toBe(connects);
		expect(server.shares).toHaveLength(1);

		server.userId = 'user_2';
		expect((await update(slug, rain({ name: 'Mine now' }))).status).toBe(403);
		expect((await remove(slug)).status).toBe(403);
		expect(server.shares[0].team).toEqual(rain());

		server.userId = null;
		const guest = await createLink(rain({ id: 'guest' }));
		server.userId = 'user_1';
		expect((await update(guest.slug, rain({ id: 'guest' }))).status).toBe(403);
		expect((await remove(guest.slug)).status).toBe(403);
		expect(server.shares).toHaveLength(2);
		expect(server.revalidated).toEqual([]);
	});

	it('creates an account link that never expires, and returns it unchanged when the team is shared again', async () => {
		const res = await create();
		expect(res.status).toBe(200);
		const { link } = await res.json();
		expect(link).toEqual({ slug: expect.stringMatching(/^[0-9A-Za-z]{10}$/), teamId: 'rain', updatedAt: expect.any(Number), hash: teamHash(rain()) });
		expect(server.shares[0]).toMatchObject({ ownerId: 'user_1', teamId: 'rain' });
		expect(server.limits.size).toBe(0);
		expect((await (await shares.GET()).json()).links).toEqual([link]);
		expect(await createLink(rain({ name: 'Edited' }))).toEqual(link);
		expect(server.shares).toHaveLength(1);

		// two presses at once
		const [a, b] = await Promise.all([createLink(rain({ id: 'sun' })), createLink(rain({ id: 'sun' }))]);
		expect(a).toEqual(b);
		expect(server.shares).toHaveLength(2);

		server.slugTaken = 2;
		expect((await create(rain({ id: 'hail' }))).status).toBe(200);
	});

	it('stops at 100 links, but still returns an existing one, and holds the cap when many teams arrive at once', async () => {
		server.shares = Array.from({ length: 100 }, (_, i) => ({ slug: `slug${i}`, ownerId: 'user_1', teamId: `t${i}`, team: rain(), updatedAt: new Date() }));
		expect((await create()).status).toBe(409);
		expect((await create(rain({ id: 't5' }))).status).toBe(200);
		expect(server.shares).toHaveLength(100);

		server.shares = [];
		const sendAll = (count: number) => Promise.all(Array.from({ length: count }, async (_, i) => (await create(rain({ id: `burst${i}` }))).status));
		const burst = await sendAll(250);
		expect(new Set([...burst, 200, 409])).toEqual(new Set([200, 409]));
		expect(burst.filter((status) => status === 200)).toHaveLength(server.shares.length);
		expect(server.shares.length).toBeLessThanOrEqual(100);
		server.shares = [];
		for (let i = 0; i < 100; i++) expect((await create(rain({ id: `t${i}` }))).status).toBe(200);
		expect(await sendAll(5)).toEqual([409, 409, 409, 409, 409]);
		expect(server.shares).toHaveLength(100);
	});

	it('refuses a bad body before touching the database, a body that never ends, a broken upload and an update with the wrong team', async () => {
		const bodies = ['{not json', 'null', '[]', '{}', { team: null }, { team: rain({ members: [] }) }, { team: rain(), pad: 'x'.repeat(70_000) }];
		for (const body of bodies) expect((await shares.POST(send('POST', body))).status, JSON.stringify(body).slice(0, 40)).toBe(400);
		expect((await shares.POST(req('/api/shares', { method: 'POST' }))).status).toBe(400);
		expect(server.connects).toBe(0);

		let endless = 0;
		const body = new ReadableStream({
			pull: (controller) => {
				endless++;
				controller.enqueue(new Uint8Array(16 * 1024));
			},
		});
		expect((await shares.POST(req('/api/shares', { method: 'POST', body, duplex: 'half' } as RequestInit))).status).toBe(400);
		expect(endless).toBeLessThan(10);

		const { slug } = await createLink();
		const broken = (method: string) => {
			let pulls = 0;
			const body = new ReadableStream({ pull: (controller) => (pulls++ ? controller.error(new Error('aborted')) : controller.enqueue(new TextEncoder().encode('{"team":'))) });
			return { method, body, duplex: 'half' } as RequestInit;
		};
		expect((await shares.POST(req('/api/shares', broken('POST')))).status).toBe(400);
		expect((await share.PUT(req('/api/shares/x', broken('PUT')), at(slug))).status).toBe(400);

		expect((await update(slug, rain({ id: 'other' }))).status).toBe(400);
		expect((await update(slug, null)).status).toBe(400);
		expect(server.shares[0].team).toEqual(rain());
		expect(server.revalidated).toEqual([]);
	});

	it('stores only known fields, lists a link only for its account, and shows it to anyone without its owner', async () => {
		const { slug, updatedAt } = await createLink({ ...rain(), ownerId: 'user_9', evil: '<script>' });
		expect(server.shares[0].team).toEqual(rain());
		expect(server.shares[0].ownerId).toBe('user_1');
		server.userId = 'user_2';
		expect((await (await shares.GET()).json()).links).toEqual([]);
		server.userId = null;
		expect(await (await read(slug)).json()).toEqual({ slug, team: rain(), updatedAt });
	});

	it('lets the owner update and delete a link, and refreshes its page and old image', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: 1000 });
		const { slug, hash } = await createLink();
		const paths = (updatedAt: number) => [`/t/${slug}`, `/t/${slug}/opengraph-image/${updatedAt}`];
		vi.setSystemTime(2000);
		const res = await update(slug, rain({ name: 'Sun' }));
		const { link } = await res.json();
		expect(link).toMatchObject({ slug, hash: teamHash(rain({ name: 'Sun' })) });
		expect(link.hash).not.toBe(hash);
		expect(link.updatedAt).toBe(2000);
		expect((await (await read(slug)).json()).team.name).toBe('Sun');
		expect(server.revalidated).toEqual(paths(1000));
		vi.setSystemTime(3000);
		expect((await remove(slug)).status).toBe(204);
		expect((await read(slug)).status).toBe(404);
		expect(server.revalidated).toEqual([...paths(1000), ...paths(2000)]);
	});

	it('answers 404 for a bad slug without touching the database, and for an unknown slug', async () => {
		for (const slug of ['short', 'abcDEF12345', '../abcDEF1', '$ne'])
			for (const res of [await read(slug), await update(slug), await remove(slug)]) expect(res.status).toBe(404);
		expect(server.connects).toBe(0);
		for (const res of [await read('abcDEF1234'), await update('abcDEF1234'), await remove('abcDEF1234')]) expect(res.status).toBe(404);
	});

	describe('when the account is deleted', () => {
		const pages = ({ slug, updatedAt }: { slug: string; updatedAt: number }) => [`/t/${slug}`, `/t/${slug}/opengraph-image/${updatedAt}`];
		const listed = async () => (await (await shares.GET()).json()).links;
		const saveLibrary = () => put({ library: emptyLibrary() });
		beforeEach(async () => {
			expect((await saveLibrary()).status).toBe(200);
			server.revalidated = [];
		});
		afterEach(() => vi.restoreAllMocks());

		it('hides every link of the account, and only those, and nothing for a signed-out request', async () => {
			const mine = [await createLink(), await createLink(rain({ id: 'sun' }))];
			server.userId = 'user_2';
			const theirs = await createLink();
			server.userId = null;
			const guest = await createLink();
			expect((await library.DELETE()).status).toBe(401);
			expect((await read(mine[0].slug)).status).toBe(200);
			expect(server.revalidated).toEqual([]);
			server.userId = 'user_1';
			expect((await library.DELETE()).status).toBe(200);
			for (const { slug } of mine) expect((await read(slug)).status).toBe(404);
			for (const { slug } of [theirs, guest]) expect((await read(slug)).status).toBe(200);
			expect(server.revalidated).toEqual(mine.flatMap(pages));
			expect(server.doc).toBeNull();
		});

		it('treats a hidden link as gone everywhere, and never counts it toward the cap', async () => {
			const { slug } = await createLink();
			await library.DELETE();
			expect(await listed()).toEqual([]);
			expect((await update(slug)).status).toBe(404);
			expect((await update(slug, rain({ id: 'other' }))).status).toBe(404);
			expect((await remove(slug)).status).toBe(404);
			expect(server.shares).toHaveLength(1);

			server.shares = Array.from({ length: 100 }, (_, i) => ({ slug: `slug${i}`, ownerId: 'user_1', teamId: `t${i}`, team: rain(), updatedAt: new Date(), deletedAt: new Date() }));
			expect((await create()).status).toBe(200);

			// deleting and saving over and over never collects more than 100
			server.shares = [];
			await saveLibrary();
			for (const round of [1, 2, 3]) {
				for (let i = 0; i < 100; i++) expect((await create(rain({ id: `r${round}-${i}` }))).status).toBe(200);
				expect(server.shares).toHaveLength(100);
				await library.DELETE();
			}
			await saveLibrary();
			expect(await listed()).toHaveLength(100);
		});

		it('brings the same links back only when a deleted library is saved again, and saves it even when they cannot come back', async () => {
			const hidden = await createLink();
			server.shares[0].deletedAt = new Date();
			await saveLibrary();
			expect((await read(hidden.slug)).status).toBe(404);
			expect(server.revalidated).toEqual([]);

			server.shares = [];
			const link = await createLink();
			await library.DELETE();
			server.revalidated = [];
			expect((await saveLibrary()).status).toBe(200);
			expect((await read(link.slug)).status).toBe(200);
			expect(await listed()).toEqual([link]);
			expect(server.revalidated).toEqual(pages(link));

			const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
			await library.DELETE();
			server.broken.add('Share.updateMany');
			expect((await saveLibrary()).status).toBe(200);
			expect(server.doc).not.toBeNull();
			expect(logged).toHaveBeenCalledOnce();
		});

		it('shows the old link with the current team when the team is shared again', async () => {
			vi.useFakeTimers({ toFake: ['Date'], now: 1000 });
			const old = await createLink();
			await library.DELETE();
			server.revalidated = [];
			vi.setSystemTime(2000);
			const link = await createLink(rain({ name: 'Now' }));
			expect(link).toMatchObject({ slug: old.slug, updatedAt: 2000, hash: teamHash(rain({ name: 'Now' })) });
			expect((await (await read(old.slug)).json()).team.name).toBe('Now');
			expect(server.shares).toHaveLength(1);
			expect(server.revalidated).toEqual(pages(old));
		});

		it('answers 500 when a database call fails, clears the pages, and finishes on a second try', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => {});
			for (const call of ['Share.updateMany', 'User.deleteOne']) {
				server.shares = [];
				await saveLibrary();
				server.revalidated = [];
				const link = await createLink();
				server.broken.add(call);
				expect((await library.DELETE()).status, call).toBe(500);
				expect(server.doc, call).not.toBeNull();
				expect(server.revalidated, call).toEqual(pages(link));
				server.broken.clear();
				expect((await library.DELETE()).status, call).toBe(200);
				expect(server.doc, call).toBeNull();
				expect((await read(link.slug)).status, call).toBe(404);
			}
		});
	});

	describe('as a guest', () => {
		beforeEach(() => {
			server.userId = null;
			vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T10:00:00Z') });
		});
		const DAY = 86_400_000;
		const startOver = () => {
			server.shares = [];
			server.limits.clear();
		};

		it('creates a new link every time, each good for 30 days and hidden once it expires', async () => {
			const [a, b] = [await createLink(), await createLink()];
			expect(a.slug).not.toBe(b.slug);
			expect(a.expiresAt).toBe(Date.now() + 30 * DAY);
			expect(server.shares.every((s) => !('ownerId' in s))).toBe(true);
			expect(await (await read(a.slug)).json()).toMatchObject({ team: rain(), expiresAt: a.expiresAt });
			// the database drops an expired record late
			vi.setSystemTime(a.expiresAt - 1);
			expect((await read(a.slug)).status).toBe(200);
			vi.setSystemTime(a.expiresAt);
			expect((await read(a.slug)).status).toBe(404);
			expect(server.shares).toHaveLength(2);
		});

		it('allows 10 links an hour and 40 a day per address', async () => {
			for (let i = 0; i < 10; i++) expect((await create()).status).toBe(200);
			expect((await create()).status).toBe(429);
			expect((await create(rain(), '198.51.100.4')).status).toBe(200);
			expect(server.shares).toHaveLength(11);
			vi.setSystemTime(Date.now() + DAY / 24);
			expect((await create()).status).toBe(200);

			startOver();
			let made = 0;
			for (let hour = 0; hour < 6; hour++) {
				for (let i = 0; i < 12; i++) if ((await create()).status === 200) made++;
				vi.setSystemTime(Date.now() + DAY / 24);
			}
			expect(made).toBe(40);
			vi.setSystemTime(Date.now() + DAY);
			expect((await create()).status).toBe(200);
		});

		it('counts no bad team, stores no address, and drops each count when its period ends', async () => {
			await create({ id: 'x' });
			expect(server.limits.size).toBe(0);
			await create();
			const limits = [...server.limits];
			expect(JSON.stringify(limits)).not.toContain('203.0.113.7');
			expect(limits.map(([id]) => id)).toEqual([expect.stringMatching(/^[0-9a-f]{64}:hour:\d+$/), expect.stringMatching(/^[0-9a-f]{64}:day:\d+$/), expect.stringMatching(/^all:day:\d+$/)]);
			expect(limits.map(([, { expiresAt }]) => expiresAt.toISOString())).toEqual(['2026-12-16T11:00:00.000Z', '2026-12-17T00:00:00.000Z', '2026-12-17T00:00:00.000Z']);
		});

		it('counts one visitor however the address is written: a whole IPv6 /64, an IPv4 address inside an IPv6 one, a missing address', async () => {
			const fill = async (ip: string) => {
				for (let i = 0; i < 10; i++) expect((await create(rain(), ip)).status).toBe(200);
			};
			await fill('2001:db8:0:1::1');
			for (const ip of ['2001:db8:0:1::2', '2001:db8:0:1:ffff:ffff:ffff:ffff', '2001:0DB8:0000:0001:0000:0000:0000:0009', '2001:db8:0:1:a:b:192.0.2.1', '2001:db8:0:1::1%eth0'])
				expect((await create(rain(), ip)).status, ip).toBe(429);
			for (const ip of ['2001:db8:0:2::1', '2001:db8::1', '2001:db8:1:1::1', '::1', '::']) expect((await create(rain(), ip)).status, ip).toBe(200);

			startOver();
			await fill('203.0.113.7');
			for (const ip of ['::ffff:203.0.113.7', '::FFFF:cb00:7107', '0:0:0:0:0:ffff:203.0.113.7']) expect((await create(rain(), ip)).status, ip).toBe(429);
			for (const ip of ['::ffff:203.0.113.8', '203.0.113.8', '64:ff9b::203.0.113.7']) expect((await create(rain(), ip)).status, ip).toBe(200);

			startOver();
			await fill('');
			expect((await create(rain(), '')).status).toBe(429);
			expect((await create(rain(), ':::not an address]')).status).toBe(200);
		});

		it("stops at 500 guest links a day from everyone, leaves accounts alone, and does not let a blocked visitor use up everyone's links", async () => {
			for (let i = 0; i < 600; i++) await create();
			expect(server.shares).toHaveLength(10);
			expect((await create(rain(), '198.51.100.4')).status).toBe(200);

			startOver();
			for (let i = 0; i < 500; i++) expect((await create(rain(), `10.0.${i >> 8}.${i & 255}`)).status).toBe(200);
			expect((await create(rain(), '10.9.9.9')).status).toBe(429);
			expect(server.shares).toHaveLength(500);
			server.userId = 'user_1';
			expect((await create()).status).toBe(200);
			server.userId = null;
			vi.setSystemTime(new Date('2026-12-17T00:00:00Z'));
			expect((await create(rain(), '10.9.9.9')).status).toBe(200);
		});
	});
});

describe('/api/roles', () => {
	it('rejects an unknown format, and returns no roles when the upstream is down', async () => {
		expect((await roles.GET(req('/api/roles?format=../../etc'))).status).toBe(400);
		mockApi({ 'sets/gen9uu.json': () => new Response('', { status: 503 }) });
		expect(await (await roles.GET(req('/api/roles?format=gen9uu'))).json()).toEqual({ roles: {} });
	});

	it('derives the two most common roles per species from Smogon sets', async () => {
		mockApi({
			'sets/gen9ou.json': () => ({
				Garchomp: {
					'Swords Dance': { moves: ['Swords Dance', 'Earthquake'] },
					'Stealth Rock': { moves: ['Stealth Rock', 'Earthquake'] },
					'Choice Scarf': { item: 'Choice Scarf', moves: ['Earthquake'] },
				},
			}),
		});
		const { roles: out } = await (await roles.GET(req('/api/roles?format=gen9ou'))).json();
		expect(out.Garchomp).toHaveLength(2);
		expect(out.Garchomp).toEqual(expect.arrayContaining(['Setup Sweeper']));
	});
});

describe('/api/sets', () => {
	it('needs a valid format and a species, and returns that species’ sets, or none', async () => {
		expect((await sets.GET(req('/api/sets?format=gen9ou'))).status).toBe(400);
		expect((await sets.GET(req('/api/sets?format=bad&species=Mew'))).status).toBe(400);
		mockApi({
			'sets/gen9ou.json': () => ({ Mew: { Utility: { moves: ['Will-O-Wisp'] } } }),
			'sets/gen8ou.json': () => new Response('', { status: 500 }),
		});
		expect(await (await sets.GET(req('/api/sets?format=gen9ou&species=Mew'))).json()).toEqual({ sets: { Utility: { moves: ['Will-O-Wisp'] } } });
		expect(await (await sets.GET(req('/api/sets?format=gen9ou&species=Pikachu'))).json()).toEqual({ sets: {} });
		// the upstream is down
		expect(await (await sets.GET(req('/api/sets?format=gen8ou&species=Mew'))).json()).toEqual({ sets: {} });
	});
});

describe('/api/suggestions', () => {
	it('needs a species and a valid format, defaults to Gen 9 OU and lets the CDN cache an answer', async () => {
		expect((await suggestions.GET(req('/api/suggestions?species=Mew&format=x'))).status).toBe(400);
		expect((await suggestions.GET(req('/api/suggestions?format=gen9ou'))).status).toBe(400);
		mockApi({ 'stats/gen9ou.json': () => ({ pokemon: { Mew: { moves: { Psychic: 0.5 } } } }) });
		const res = await suggestions.GET(req('/api/suggestions?species=Mew'));
		expect((await res.json()).moves).toEqual([{ name: 'Psychic', usage: 50 }]);
		expect(res.headers.get('Cache-Control')).toBeTruthy();
	});

	it('ranks moves by usage, keeps set moves, and drops rare and "Nothing" moves', async () => {
		mockApi({
			'stats/gen7ou.json': () => ({ pokemon: { Mew: { moves: { 'Will-O-Wisp': 0.6, Nothing: 0.9, Rare: 0.01, Taunt: 0.2 } } } }),
			'sets/gen7ou.json': () => ({ Mew: { Set: { moves: [['Psychic', 'Rare']] } } }),
		});
		const body = await (await suggestions.GET(req('/api/suggestions?format=gen7ou&species=Mew'))).json();
		expect(body.source).toBe('usage');
		expect(body.moves).toEqual([
			{ name: 'Will-O-Wisp', usage: 60 },
			{ name: 'Taunt', usage: 20 },
			{ name: 'Rare', usage: 1 },
			{ name: 'Psychic', usage: 0 },
		]);
	});

	it('falls back to set moves, then to nothing', async () => {
		mockApi({
			'stats/gen6ou.json': () => new Response('', { status: 404 }),
			'sets/gen6ou.json': () => ({ Mew: { Set: { moves: ['Psychic'] } } }),
		});
		expect(await (await suggestions.GET(req('/api/suggestions?format=gen6ou&species=Mew'))).json()).toMatchObject({ source: 'sets', moves: [{ name: 'Psychic', usage: 0 }] });
		expect(await (await suggestions.GET(req('/api/suggestions?format=gen6ou&species=Pikachu'))).json()).toMatchObject({ source: 'none', moves: [] });
	});
});

describe('/api/validate', () => {
	const post = (body: unknown) => validate.POST(req('/api/validate', { method: 'POST', body: JSON.stringify(body) }));

	it('rejects a bad format or member list', async () => {
		expect((await post({ format: 'nope', members: [] })).status).toBe(400);
		expect((await post({ format: 'gen9ou', members: 'x' })).status).toBe(400);
		expect((await post({ format: 'gen9doesnotexist', members: [] })).status).toBe(400);
	});

	it('passes a legal team, and attributes problems to the member they are about', async () => {
		const garchomp = newSet('Garchomp', {
			ability: 'Rough Skin',
			item: 'Rocky Helmet',
			nature: 'Jolly',
			teraType: 'Steel',
			evs: { hp: 252, atk: 0, def: 4, spa: 0, spd: 0, spe: 252 },
			moves: ['Earthquake', 'Dragon Tail', 'Stealth Rock', 'Spikes'],
		});
		expect(await (await post({ format: 'gen9ou', members: [garchomp] })).json()).toEqual({ byMember: {}, team: [], count: 0 });
		const mewtwo = newSet('Mewtwo', { ability: 'Pressure', moves: ['Psystrike'], evs: { hp: 4, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } });
		const body = await (await post({ format: 'gen9ou', members: [mewtwo] })).json();
		expect(body.count).toBeGreaterThan(0);
		expect(body.byMember[mewtwo.uid].join(' ')).toMatch(/Mewtwo/);
	});

	// Known issue: the body is parsed outside a try, so bad JSON throws instead of answering 400.
	it.fails('rejects a body that is not JSON', async () => {
		expect((await validate.POST(req('/api/validate', { method: 'POST', body: '{not json' }))).status).toBe(400);
	});

	// Known issue: `m.moves.filter` throws on a member without a move list.
	it.fails('rejects a member without a move list', async () => {
		expect((await post({ format: 'gen9ou', members: [{ species: 'Mew', uid: 'x' }] })).status).toBe(400);
	});
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isChampions, speciesFor } from '../dex';
import { newSet, newTeam, statTable, type Team } from '../model';
import { SLUG_PATTERN, newSlug, sanitizeTeam, sharePath, teamHash } from '../share';
import { STRESS_CONTEXTS, buildStressLibrary } from '../../../tests/fixtures/library';

const db = vi.hoisted(() => ({
	record: null as Record<string, unknown> | null,
	connects: 0,
	queries: [] as unknown[],
}));
vi.mock('../db', () => ({
	default: async () => {
		db.connects++;
	},
	Share: {
		findOne: (query: unknown) => {
			db.queries.push(query);
			return { lean: async () => db.record };
		},
	},
}));
import { getShare } from '../shareStore';

const team = (patch: object = {}) => ({ ...newTeam({ id: 't1', name: 'Rain', members: [newSet('Kingdra', { uid: 'u1' })] }), ...patch });
const member = (patch: object) => sanitizeTeam(team({ members: [{ ...newSet('Kingdra', { uid: 'u1' }), ...patch }] }))!.members[0];

describe('slugs', () => {
	it('makes distinct slugs that match the pattern', () => {
		const slugs = Array.from({ length: 2000 }, newSlug);
		expect(slugs.every((slug) => SLUG_PATTERN.test(slug))).toBe(true);
		expect(new Set(slugs).size).toBe(slugs.length);
		expect(new Set(slugs.join('')).size).toBe(62);
		expect(sharePath('abcDEF1234')).toBe('/t/abcDEF1234');
	});

	it.each(['', 'short', 'elevenchars', 'abc/def123', 'abcDEF123\n', 'abcDEF1234\n', '../../../a', 'abcDEF12é4'])('refuses %j', (slug) => {
		expect(SLUG_PATTERN.test(slug)).toBe(false);
	});
});

describe('sanitizeTeam on real teams', () => {
	it('keeps every team the app can build, in every format', async () => {
		const { library } = await buildStressLibrary(7);
		expect(library.teams).toHaveLength(STRESS_CONTEXTS.length);
		library.teams.forEach((t) => expect(sanitizeTeam(t), t.name).toEqual(t));
	}, 60_000);

	it('keeps every species of every format, Champions included', () => {
		const contexts = [...STRESS_CONTEXTS, { mode: 'competitive' as const, gen: 9, format: 'gen9championsnatdexdraft' }];
		expect(contexts.filter(isChampions).length).toBeGreaterThan(2);
		contexts.forEach((ctx) => {
			const names = speciesFor(ctx).map((s) => s.name);
			expect(names.length).toBeGreaterThan(0);
			names.forEach((name) => expect(sanitizeTeam(team({ ...ctx, members: [{ species: name }] }))?.members[0].species, `${ctx.format} ${name}`).toBe(name));
			expect(sanitizeTeam(team(ctx))!.format).toBe(ctx.format);
		});
	});

	it('changes nothing on a second pass', () => {
		const messy = team({ name: `  a\u0000b${'😀'.repeat(50)}`, members: [{ species: 'mew', name: 'é́́́x😀😀😀😀😀😀😀😀😀', level: 999 }, { species: 'ditto' }] });
		const once = sanitizeTeam(messy)!;
		expect(sanitizeTeam(once)).toEqual(once);
	});
});

describe('sanitizeTeam on hostile input', () => {
	it.each([
		null,
		undefined,
		'team',
		7,
		[],
		{},
		team({ id: undefined }),
		team({ id: { $ne: null } }),
		team({ id: 'a'.repeat(65) }),
		team({ id: '<script>' }),
		team({ mode: 'admin' }),
		team({ gen: 0 }),
		team({ gen: 10 }),
		team({ gen: 8.5 }),
		team({ gen: '9' }),
		team({ members: [] }),
		team({ members: 'Mew' }),
		team({ members: { length: 1, 0: newSet('Mew') } }),
		team({ members: [null, 5, 'Mew', [], {}, { species: 'Fakemon' }] }),
	])('returns null for case %#', (input) => {
		expect(sanitizeTeam(input)).toBeNull();
	});

	it.each(['constructor', '__proto__', 'toString', '', 'MissingNo.', '<b>Mew</b><img>', 'a'.repeat(5000), 25, { name: 'Mew' }, ['Mew']])('drops a member with an unknown species, case %#', (species) => {
		const clean = sanitizeTeam(team({ members: [{ species }, newSet('Mew', { uid: 'u2' })] }))!;
		expect(clean.members.map((m) => m.species)).toEqual(['Mew']);
	});

	it('copies no unknown key at any depth', () => {
		const input = JSON.parse(
			JSON.stringify(team()).replace(/\{/g, '{"evil":"<script>","ownerId":"user_1","__proto__":{"polluted":true},')
		) as Team;
		const clean = sanitizeTeam(input)!;
		expect(clean).toEqual(team());
		expect(JSON.stringify(clean)).not.toMatch(/evil|ownerId|polluted/);
		expect((clean as unknown as { polluted?: boolean }).polluted).toBeUndefined();
	});

	it.each(['item', 'ability', 'nature', 'pokeball', 'hpType', 'teraType'])('blanks a bad %s', (field) => {
		['<script>', 'constructor', 'a'.repeat(5000), 5, null, {}, ['Leftovers']].forEach((value) => expect(member({ [field]: value })[field as 'item'], String(value)).toBe(''));
	});

	it('checks fields against the right table', () => {
		expect(member({ pokeball: 'Leftovers' }).pokeball).toBe('');
		expect(member({ pokeball: 'Cherish Ball' }).pokeball).toBe('Cherish Ball');
		expect(member({ hpType: 'Normal' }).hpType).toBe('');
		expect(member({ hpType: 'Fire' }).hpType).toBe('Fire');
		expect(member({ teraType: 'Stellar' }).teraType).toBe('Stellar');
		expect(member({ item: 'leftovers' }).item).toBe('Leftovers');
	});

	it('keeps at most four known moves', () => {
		expect(member({ moves: ['Surf', '<b>', 4, null, 'Hidden Power Fire', 'Rest', 'Dragon Dance', 'Protect'] }).moves).toEqual(['Surf', 'Hidden Power Fire', 'Rest', 'Dragon Dance']);
		expect(member({ moves: 'Surf' }).moves).toEqual([]);
	});

	it('clamps numbers and rejects other types', () => {
		const wild = member({ level: 1e9, happiness: -5, dynamaxLevel: 99, evs: { hp: 9999, atk: 'x', def: -1 }, ivs: { hp: 99, atk: {} } });
		expect(wild).toMatchObject({ level: 100, happiness: 0, dynamaxLevel: 10, evs: { ...statTable(0), hp: 255 }, ivs: statTable(31) });
		const typed = member({ level: 'abc', happiness: {}, dynamaxLevel: [], evs: 'x', ivs: null, shiny: 'yes', gigantamax: 1, gender: 'X' });
		expect(typed).toMatchObject({ level: 100, happiness: 255, dynamaxLevel: 10, evs: statTable(0), ivs: statTable(31), shiny: false, gigantamax: false, gender: '' });
	});

	it('cleans and clamps names', () => {
		expect(sanitizeTeam(team({ name: 'x'.repeat(500) }))!.name).toHaveLength(60);
		expect(sanitizeTeam(team({ name: '\u0000 \u{200b}\u{202e}' }))!.name).toBe('Untitled team');
		expect(sanitizeTeam(team({ name: { toString: 1 } }))!.name).toBe('Untitled team');
		expect(member({ name: 'y'.repeat(500) }).name).toHaveLength(18);
		expect(member({ name: 'a\r\nAbility: Moody\u{2028}b' }).name).toBe('a Ability: Moody b');
		expect(member({ name: '\u{202e}evil\u{2066}' }).name).toBe('evil');
		expect(member({ name: `${'a'.repeat(17)}😀` }).name).toBe('a'.repeat(17));
		expect(member({ name: `z${'̵'.repeat(400)}` }).name).toBe('z');
		expect(member({ name: 'Zoë 👩\u{200d}🚀 ピカ' }).name).toBe('Zoë 👩\u{200d}🚀 ピカ');
		expect(member({ name: 12 }).name).toBe('');
	});

	it.each([0xad, 0x34f, 0x61c, 0x115f, 0x1160, 0x17b4, 0x180e, 0x200b, 0x200c, 0x200d, 0x200e, 0x202e, 0x2066, 0x2800, 0x3164, 0xfe0f, 0xfeff, 0xffa0, 0xfff9, 0xfffb, 0xe0001, 0xe0041])('removes hidden text written with character %i', (code) => {
		const hidden = String.fromCodePoint(code).repeat(5);
		expect(sanitizeTeam(team({ name: hidden }))!.name).toBe('Untitled team');
		expect(sanitizeTeam(team({ name: String.fromCodePoint(code) }))!.name).toBe('Untitled team');
		expect(member({ name: `${hidden} ${hidden}` }).name).toBe('');
		expect(member({ name: `a${hidden}b` }).name.replace(/\s/g, '')).toBe('ab');
	});

	it.each(['\u{2764}\u{fe0f}\u{200d}\u{1f525}', '\u{1f469}\u{200d}\u{1f680} Ace', '\u{645}\u{6cc}\u{200c}\u{62e}\u{648}\u{627}\u{647}\u{645}', '피카츄', 'पिकाचू', 'ปิกาจู'])('keeps %s as typed', (name) => {
		expect(member({ name }).name).toBe(name);
	});

	it('gives the same name on a second pass, whatever goes in', () => {
		const parts = [0x61, 0x62, 0x20, 0x1f600, 0x200d, 0x200c, 0xfe0f, 0x301, 0x335, 0x3164, 0, 0xd800, 0xdc00, 0xa0, 0x202e, 0xe0041].map((code) => String.fromCodePoint(code));
		let seed = 1;
		const next = () => (seed = (seed * 16807) % 2147483647);
		Array.from({ length: 20_000 }, () => Array.from({ length: next() % 40 }, () => parts[next() % parts.length]).join('')).forEach((name) => {
			const once = member({ name }).name;
			expect(once.length).toBeLessThanOrEqual(18);
			expect(member({ name: once }).name, JSON.stringify(name)).toBe(once);
		});
	});

	it('keeps six members after dropping unknown ones', () => {
		const members = [{ species: 'Nope' }, ...Array.from({ length: 9 }, () => newSet('Mew'))];
		expect(sanitizeTeam(team({ members }))!.members).toHaveLength(6);
	});

	it('gives members with missing or repeated uids the same new uids every time', () => {
		const members = [{ species: 'Mew', uid: 'same' }, { species: 'Ditto', uid: 'same' }, { species: 'Muk' }];
		expect(sanitizeTeam(team({ members }))!.members.map((m) => m.uid)).toEqual(['m0', 'm1', 'm2']);
	});

	it.each([
		['gen9ou', 9, 'gen9ou'],
		['gen9vgc2024regg', 9, 'gen9ou'],
		['gen9visitevilexampledotcomforfreepokemon', 9, 'gen9ou'],
		['gen9championsdraft', 9, 'gen9championsdraft'],
		['gen8championsdraft', 8, 'gen8ou'],
		['gen9ou-box', 9, 'gen9ou'],
		['gen8ou', 9, 'gen9ou'],
		['gen9', 9, 'gen9ou'],
		['<script>', 7, 'gen7ou'],
		[`gen9${'a'.repeat(500)}`, 9, 'gen9ou'],
		[{ $gt: '' }, 3, 'gen3ou'],
	])('falls back to a safe format, case %#', (format, gen, expected) => {
		expect(sanitizeTeam(team({ format, gen }))!.format).toBe(expected);
	});

	it('gives every casual team the casual format', () => {
		expect(sanitizeTeam(team({ mode: 'casual', format: 'gen9championsou' }))!.format).toBe('casual');
	});
});

describe('teamHash', () => {
	it('ignores key order, uids and unknown keys', () => {
		const base = team();
		const reversed = (value: unknown): unknown =>
			value && typeof value === 'object' && !Array.isArray(value)
				? Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, reversed(v)]))
				: Array.isArray(value)
					? value.map(reversed)
					: value;
		expect(teamHash(reversed(base) as Team)).toBe(teamHash(base));
		expect(teamHash(sanitizeTeam(base)!)).toBe(teamHash(base));
		expect(teamHash({ ...base, members: [{ ...base.members[0], uid: 'other' }] })).toBe(teamHash(base));
		expect(teamHash({ ...base, extra: 1 } as Team)).toBe(teamHash(base));
	});

	it('changes with every visible field', () => {
		const set = newSet('Kingdra', { uid: 'u1' });
		const changes: Partial<typeof set>[] = [{ species: 'Mew' }, { name: 'K' }, { item: 'Leftovers' }, { ability: 'Sniper' }, { nature: 'Modest' }, { gender: 'M' }, { shiny: true }, { happiness: 0 }, { pokeball: 'Dive Ball' }, { level: 50 }, { evs: statTable(4) }, { ivs: statTable(0) }, { moves: ['Surf'] }, { hpType: 'Fire' }, { dynamaxLevel: 0 }, { gigantamax: true }, { teraType: 'Water' }];
		const hashes = [team(), team({ name: 'Sun' }), team({ format: 'gen9uu' }), ...changes.map((c) => team({ members: [{ ...set, ...c }] }))].map(teamHash);
		expect(new Set(hashes).size).toBe(hashes.length);
	});

	it('gives a string for a team with nothing to share', () => {
		expect(teamHash(newTeam())).toMatch(/^[0-9a-z]+$/);
	});
});

describe('getShare', () => {
	beforeEach(() => Object.assign(db, { record: null, connects: 0, queries: [] }));

	it('never reaches the database with a bad slug', async () => {
		for (const slug of ['', 'short', 'abcDEF12345', '../abcDEF1', { $ne: '' } as unknown as string]) expect(await getShare(slug)).toBeNull();
		expect(db.connects).toBe(0);
		expect(db.queries).toEqual([]);
	});

	it('returns the team without the owner, cleaned again on the way out', async () => {
		db.record = { slug: 'abcDEF1234', ownerId: 'user_1', teamId: 't1', team: team({ evil: 1 }), updatedAt: new Date(5) };
		expect(await getShare('abcDEF1234')).toEqual({ slug: 'abcDEF1234', team: team(), updatedAt: 5 });
		expect(db.queries).toEqual([{ slug: 'abcDEF1234' }]);
	});

	it('returns a guest link until it expires, even when the record is still there', async () => {
		const guest = { slug: 'abcDEF1234', teamId: 't1', team: team(), updatedAt: new Date(5) };
		const later = Date.now() + 60_000;
		db.record = { ...guest, expiresAt: new Date(later) };
		expect(await getShare('abcDEF1234')).toEqual({ slug: 'abcDEF1234', team: team(), updatedAt: 5, expiresAt: later });
		db.record = { ...guest, expiresAt: new Date(Date.now() - 1) };
		expect(await getShare('abcDEF1234')).toBeNull();
	});

	it('returns null for an unknown slug and for a record with no usable team', async () => {
		expect(await getShare('abcDEF1234')).toBeNull();
		db.record = { slug: 'abcDEF1234', team: {}, updatedAt: new Date(5) };
		expect(await getShare('abcDEF1234')).toBeNull();
	});
});

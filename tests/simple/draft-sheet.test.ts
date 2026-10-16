import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '@/app/api/draft/sheet/route';
import { parseLeague, resolveSpecies } from '@/lib/draft/league';
import { leagueWorkbook, workbook } from '../helpers/workbook';

const SHEET = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The sheet as Google serves it: an .xlsx with the sheet's title in the file name. */
function exported(title = 'Summer League 2026') {
	return new Response(new Uint8Array(leagueWorkbook()), {
		status: 200,
		headers: { 'content-type': XLSX, 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${title}.xlsx`)}` },
	});
}

const get = (sheet: string) => GET(new Request(`http://localhost/api/draft/sheet?sheet=${encodeURIComponent(sheet)}`));

afterEach(() => vi.unstubAllGlobals());

describe('league parser', () => {
	it('reads tiers, bans, coaches, budget and rules from the workbook', () => {
		const league = parseLeague(leagueWorkbook(), { kind: 'file', name: 'League.xlsx' }, 'Summer League 2026');
		expect(league.title).toBe('Summer League 2026');
		expect(league.tiers).toEqual([
			{ species: 'Hoopa-Unbound', points: 20, tera: 8 },
			{ species: 'Kyurem', points: 20, tera: 9 },
			{ species: 'Latias', points: 8, tera: null },
			{ species: 'Tyranitar', points: 8, tera: null },
			{ species: 'Zamazenta', points: 8, tera: null },
		]);
		expect(league.banned).toEqual(['Calyrex-Shadow']);
		expect(league.complexBans).toEqual([{ species: 'Basculegion', with: 'Last Respects' }]);
		expect(league.budget.points[0].value).toBe(40);
		expect(league.budget.picks[0].value).toBe(6);
		expect(league.budget.teraPoints[0].value).toBe(12);
		expect(league.coaches).toEqual([
			{ name: 'Liam', picks: [{ species: 'Kyurem', captain: true }, { species: 'Tyranitar', captain: false }, { species: 'Latias', captain: false }] },
			{ name: 'Ava', picks: [{ species: 'Zamazenta', captain: false }, { species: 'Hoopa-Unbound', captain: false }] },
		]);
	});

	it('turns the Rules text into Showdown rules, and lists the lines it cannot check', () => {
		const { rules } = parseLeague(leagueWorkbook(), { kind: 'file', name: 'League.xlsx' });
		expect(rules.format).toBe('gen9ou');
		expect(rules.level).toBe(50);
		expect(rules.custom).toEqual(expect.arrayContaining(['Adjust Level = 50', 'OHKO Clause', '-Baton Pass', '-Calyrex-Shadow', '-Basculegion + Last Respects']));
		expect(rules.notEnforced).toEqual(['Mega evolutions are allowed']);
	});

	it('refuses a workbook without a Tiers tab, and a file that is not a workbook', () => {
		const source = { kind: 'file' as const, name: 'x.xlsx' };
		expect(() => parseLeague(workbook({ Rules: [['Level 50']] }), source)).toThrow("couldn't find a Tiers tab");
		expect(() => parseLeague(Buffer.from('not a workbook'), source)).toThrow('not an Excel workbook');
	});

	it('matches a sheet name with an alias or a close typo', () => {
		expect(resolveSpecies('Tauros-Aqua')).toBe('Tauros-Paldea-Aqua');
		expect(resolveSpecies('Halwucha-Mega')).toBe('Hawlucha-Mega');
		expect(resolveSpecies('Not A Pokemon')).toBeNull();
	});
});

describe('GET /api/draft/sheet', () => {
	it('refuses a link that is not a Google Sheets link', async () => {
		const res = await get('https://example.com/not-a-sheet');
		expect(res.status).toBe(400);
		expect((await res.json()).error).toContain("isn't a Google Sheets link");
	});

	it('reads a shared sheet and names it after the file', async () => {
		const fetch = vi.fn(async () => exported('Woodson Drafters'));
		vi.stubGlobal('fetch', fetch);
		const res = await get(SHEET('sheetGetShared00000001'));
		expect(res.status).toBe(200);
		const { league } = await res.json();
		expect(league.title).toBe('Woodson Drafters');
		expect(league.source).toEqual({ kind: 'google', sheetId: 'sheetGetShared00000001', url: 'https://docs.google.com/spreadsheets/d/sheetGetShared00000001' });
		expect(fetch).toHaveBeenCalledWith('https://docs.google.com/spreadsheets/d/sheetGetShared00000001/export?format=xlsx', expect.anything());
	});

	it('answers a private sheet, which Google serves as a sign-in page, with the sharing instruction', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>Sign in</html>', { status: 200, headers: { 'content-type': 'text/html' } })));
		const res = await get(SHEET('sheetGetPrivate000000002'));
		expect(res.status).toBe(403);
		expect((await res.json()).error).toContain('Anyone with the link');
	});

	it('reports a network failure as a 502', async () => {
		vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
		const res = await get(SHEET('sheetGetOffline000000003'));
		expect(res.status).toBe(502);
	});

	it('serves a sheet read in the last minute from the cache', async () => {
		const fetch = vi.fn(async () => exported());
		vi.stubGlobal('fetch', fetch);
		const id = 'sheetGetCached000000004';
		await get(SHEET(id));
		await get(SHEET(id));
		expect(fetch).toHaveBeenCalledTimes(1);
	});
});

describe('POST /api/draft/sheet', () => {
	// Next's edge Request polyfill (loaded by next/server) can't parse multipart bodies under test, so the route gets a
	// form stand-in. The route only reads `get('file')` and then the file's name, size and bytes, so a plain object
	// with those is enough. It avoids the File class, which not every Node runtime exports from `node:buffer`.
	const upload = (field: string, bytes: Buffer | string, filename = 'League.xlsx') => {
		const body = Buffer.from(bytes);
		const file = {
			name: filename,
			size: body.length,
			arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
		};
		const fields = new Map<string, unknown>([[field, file]]);
		return POST({ formData: async () => ({ get: (k: string) => fields.get(k) ?? null }) } as unknown as Request);
	};

	it('needs a file in the file field', async () => {
		const res = await upload('other', 'not a file');
		expect(res.status).toBe(400);
		expect((await res.json()).error).toContain('Choose an .xlsx file');
	});

	it('reads an uploaded workbook as a static file', async () => {
		const res = await upload('file', leagueWorkbook(), 'Summer League.xlsx');
		expect(res.status).toBe(200);
		const { league } = await res.json();
		expect(league.source).toEqual({ kind: 'file', name: 'Summer League.xlsx' });
		expect(league.title).toBe('Summer League');
		expect(league.tiers).toHaveLength(5);
	});

	it('refuses a file that is not a workbook', async () => {
		const res = await upload('file', 'plain text', 'notes.xlsx');
		expect(res.status).toBe(422);
		expect((await res.json()).error).toContain('not an Excel workbook');
	});
});

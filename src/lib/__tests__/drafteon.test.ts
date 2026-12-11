// @vitest-environment node
// The upload route reads node:zlib, which a production build (Vercel sets NODE_ENV=production) stubs out under jsdom.
import { describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/draft/sheet/route';
import { defaultSettings } from '@/lib/draft/draft';
import { drafteonSpecies, parseDrafteon } from '@/lib/draft/drafteon';
import { DRAFTEON_SCRIPT } from '@/lib/draft/drafteonScript';

const LEAGUE = 'lea_06h2x66k4hwqde2nbc7cppsmrw';
const SEASON = 'sea_1';
const BOARD = 'dbd_1';

// The shapes Drafteon's own frontend reads, trimmed to what matters here.
const api: Record<string, unknown> = {
	[`leagues/${LEAGUE}`]: { ID: LEAGUE, Name: 'Woodson Drafters', FormatID: 'fmt_x', RulesMarkdown: '## Battle Clauses\n- **Species Clause**\n- Baton Pass is banned\n- Bring a snack\n## Draft\nTrades close in week 5' },
	[`leagues/${LEAGUE}/seasons`]: [
		{ ID: 'sea_0', Number: 1 },
		{ ID: SEASON, Number: 2 },
	],
	[`leagues/${LEAGUE}/seasons/${SEASON}`]: { ID: SEASON, Name: 'Season 2', DraftBudget: 95, MaxTeamDraftCount: 11, DraftboardID: BOARD, Draftboard: { ID: BOARD, FormatID: 'fmt_natdex' } },
	[`leagues/${LEAGUE}/seasons/${SEASON}/teams`]: [
		{ ID: 'tea_me', TeamName: 'Seadras', Manager: { ID: 'u1', Username: 'Liam', Email: 'x' } },
		{ ID: 'tea_rival', TeamName: 'Rivals', Manager: { ID: 'u2', Username: 'Rival' } },
	],
	[`leagues/${LEAGUE}/seasons/${SEASON}/trades`]: [
		{ PokemonID: 'pok_chomp', FromDraftboardID: BOARD, ToTeamID: 'tea_rival', OrderNumber: 1 },
		{ PokemonID: 'pok_kingdra', FromDraftboardID: BOARD, ToTeamID: 'tea_me', OrderNumber: 2 },
		{ PokemonID: 'pok_tauros', FromDraftboardID: BOARD, ToTeamID: 'tea_me', OrderNumber: 3 },
		{ PokemonID: 'pok_tauros', FromTeamID: 'tea_me', ToTeamID: 'tea_rival', OrderNumber: 4 },
		{ PokemonID: 'pok_kingdra', FromTeamID: 'tea_me', ToDraftboardID: BOARD, OrderNumber: 5 },
		{ PokemonID: 'pok_zard', FromDraftboardID: BOARD, ToTeamID: 'tea_me', OrderNumber: 6 },
	],
	[`draftboards/${BOARD}/pokemon`]: [
		{ ID: 'pok_chomp', Name: 'GARCHOMP', Variant: null, State: 'ALLOWED', Points: 17, GenusTagline: 'x' },
		{ ID: 'pok_kingdra', Name: 'KINGDRA', Variant: null, State: 'ALLOWED', Points: 9 },
		{ ID: 'pok_tauros', Name: 'TAUROS', Variant: 'PALDEA-AQUA-BREED', State: 'ALLOWED', Points: 8 },
		{ ID: 'pok_zard', Name: 'CHARIZARD', Variant: 'MEGA X', State: 'ALLOWED', Points: 18 },
		{ ID: 'pok_koraidon', Name: 'KORAIDON', Variant: null, State: 'BANNED', Points: 0 },
		{ ID: 'pok_typo', Name: 'MISSINGNOPE', Variant: 'GLITCH', State: 'ALLOWED', Points: 1 },
	],
	whoami: { User: { ID: 'u1', Username: 'Liam', Email: 'x' } },
	'public/formats': [{ ID: 'fmt_natdex', Name: 'NatDex', MoveRuleset: 'CHAMPIONS' }],
};

/** Runs the console script against a fake Drafteon and returns what it copies. */
async function runScript(path = `/leagues/${LEAGUE}/draftpool`, status = 200) {
	let copied = '';
	const failed = vi.fn();
	const fetch = async (url: string) => {
		const key = url.replace(/^\/api\//, '');
		if (status !== 200) return new Response('{}', { status });
		return key in api ? new Response(JSON.stringify({ Data: api[key] })) : new Response('{}', { status: 404 });
	};
	const console = { log: () => undefined, error: failed };
	// the console only defines copy while the pasted line first runs, so it's gone after the script's first await
	vi.stubGlobal('copy', (s: string) => (copied = s));
	const done = new Function('location', 'fetch', 'console', `return ${DRAFTEON_SCRIPT}`)({ hostname: 'drafteon.com', origin: 'https://drafteon.com', pathname: path }, fetch, console);
	vi.unstubAllGlobals();
	await done;
	return { copied, failed };
}

describe('Drafteon import', () => {
	it('resolves Drafteon forms to Showdown names without falling back to the base form', () => {
		expect(drafteonSpecies('TAUROS', 'PALDEA-AQUA-BREED')).toBe('Tauros-Paldea-Aqua');
		expect(drafteonSpecies('CHARIZARD', 'MEGA X')).toBe('Charizard-Mega-X');
		expect(drafteonSpecies('BASCULEGION', 'FEMALE')).toBe('Basculegion-F');
		expect(drafteonSpecies('NINETALES', 'ALOLA')).toBe('Ninetales-Alola');
		expect(drafteonSpecies('DARMANITAN', 'GALAR_STANDARD')).toBe('Darmanitan-Galar');
		expect(drafteonSpecies('DARMANITAN', 'GALAR_ZEN')).toBe('Darmanitan-Galar-Zen');
		expect(drafteonSpecies('ROCKRUFF', 'OWN_TEMPO')).toBe('Rockruff-Dusk');
		expect(drafteonSpecies('KINGDRA', 'NOT A FORM')).toBeNull();
	});

	it('copies the latest season, trimmed to the fields Kingdra reads', async () => {
		const { copied, failed } = await runScript();
		expect(failed).not.toHaveBeenCalled();
		const data = JSON.parse(copied);
		expect(data).toMatchObject({ kingdra: 'drafteon', season: { ID: SEASON, DraftBudget: 95 }, format: { Name: 'NatDex', MoveRuleset: 'CHAMPIONS' } });
		expect(data.pokemon[0]).toEqual({ ID: 'pok_chomp', Name: 'GARCHOMP', Variant: null, State: 'ALLOWED', Points: 17 });
		expect(data.teams[0]).toEqual({ ID: 'tea_me', TeamName: 'Seadras', Manager: { Username: 'Liam' } });
		expect(data.myTeamID).toBe('tea_me');
		expect(copied).not.toContain('Email');
	});

	it('explains what to do off a league page or signed out', async () => {
		expect((await runScript('/leagues')).failed).toHaveBeenCalledWith(expect.stringContaining('Open your league'));
		expect((await runScript(undefined, 401)).failed).toHaveBeenCalledWith(expect.stringContaining('Sign in to Drafteon'));
	});

	it('reads prices, bans, picks after trades and drops, budgets, rules and the Champions National Dex format', async () => {
		const league = parseDrafteon(JSON.parse((await runScript()).copied));
		expect(league.source).toEqual({ kind: 'drafteon', leagueId: LEAGUE, url: `https://drafteon.com/leagues/${LEAGUE}/draftpool` });
		expect(league.title).toBe('Woodson Drafters · Season 2');
		expect(league.tiers.map((t) => `${t.species} ${t.points}`)).toEqual(['Charizard-Mega-X 18', 'Garchomp 17', 'Kingdra 9', 'Tauros-Paldea-Aqua 8']);
		expect(league.banned).toEqual(['Koraidon']);
		expect(league.unmatched).toEqual(['MISSINGNOPE GLITCH']);
		expect(league.coaches).toEqual([
			{ name: 'Liam', picks: [{ species: 'Charizard-Mega-X' }] },
			{ name: 'Rival', picks: [{ species: 'Garchomp' }, { species: 'Tauros-Paldea-Aqua' }] },
		]);
		expect(league.budget).toEqual({ points: [{ value: 95, where: 'Drafteon season settings' }], picks: [{ value: 11, where: 'Drafteon season settings' }] });
		expect(league.rules.format).toBe('gen9championsnatdexdraft');
		expect(league.rules.custom).toEqual(expect.arrayContaining(['Species Clause', '-Baton Pass', '-Koraidon']));
		expect(league.rules.notEnforced).toEqual(['Bring a snack']);
		expect(defaultSettings(league)).toMatchObject({ format: 'gen9championsnatdexdraft', points: 95, picks: 11, coach: 'Liam' });
	});

	it('names a coach by their team when the export has no manager, and picks nobody as you', () => {
		const league = parseDrafteon({
			kingdra: 'drafteon',
			version: 1,
			url: '',
			league: { ID: LEAGUE, RulesMarkdown: '- OHKO Clause' },
			season: {},
			teams: [{ ID: 't1', TeamName: 'Solo' }],
			trades: [{ PokemonID: 'p1', FromDraftboardID: 'b', ToTeamID: 't1', OrderNumber: 1 }],
			pokemon: [{ ID: 'p1', Name: 'PELIPPER', State: 'DRAFTED', Points: 5 }],
			format: { Name: 'Draft', MoveRuleset: 'GEN9' },
		});
		expect(league.coaches).toEqual([{ name: 'Solo', picks: [{ species: 'Pelipper' }] }]);
		expect(defaultSettings(league).coach).toBeNull();
		expect(league.rules.format).toBeNull();
		expect(league.rules.custom).toEqual(['OHKO Clause']);
	});

	it('rejects anything that is not an export', () => {
		expect(() => parseDrafteon({ hello: 1 })).toThrow("isn't Kingdra's Drafteon export");
		expect(() => parseDrafteon({ kingdra: 'drafteon', pokemon: [] })).toThrow('draft pool');
	});

	it('takes a pasted export through the upload route as a .json file', async () => {
		const upload = (text: string) => {
			const body = new FormData();
			body.append('file', new File([text], 'drafteon.json', { type: 'application/json' }));
			return POST(new Request('http://localhost/api/draft/sheet', { method: 'POST', body }));
		};
		const ok = await upload((await runScript()).copied);
		expect(ok.status).toBe(200);
		expect((await ok.json()).league.source.kind).toBe('drafteon');
		const bad = await upload('{not json');
		expect(bad.status).toBe(422);
		expect((await bad.json()).error).toContain("isn't Kingdra's Drafteon export");
	});
});

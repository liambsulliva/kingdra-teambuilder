import { beforeAll, describe, expect, it } from 'vitest';
import { Dex } from '@pkmn/dex';
import {
	abilitiesFor,
	calcStats,
	canUseSpecies,
	evolutionLine,
	fieldsFor,
	formatInfo,
	getMove,
	getSpecies,
	itemsFor,
	learnableMoves,
	speciesInTier,
	trainingLimits,
	evTotal,
} from '@/lib/dex';
import { BOX_SIZE, MAX_MOVES, MAX_TEAM_SIZE, STATS, newSet, normalizeLibrary, type Library, type PokemonSet, type Team } from '@/lib/model';
import { exportSet, exportTeam, importSet, importTeams } from '@/lib/showdown';
import { tierTabs } from '@/components/browse/BottomPanel';
import { BOXED_POKEMON, STRESS_CONTEXTS, buildStressLibrary, clone, type StressLibrary } from '../fixtures/library';

let stress: StressLibrary;
let lib: Library;
const withoutUid = (s: PokemonSet) => ({ ...s, uid: '' });

beforeAll(async () => {
	stress = await buildStressLibrary();
	lib = stress.library;
	console.info(`[stress] seed ${stress.seed}: ${lib.teams.length} teams, ${stress.allSets.length} Pokémon (replay with STRESS_SEED=${stress.seed})`);
});

describe('the stress library', () => {
	it('has the teams, boxes and ids the suite counts on, and a different seed builds another', async () => {
		expect(lib.teams.length).toBeGreaterThanOrEqual(30);
		expect(new Set(lib.teams.map((t) => t.gen))).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9]));
		expect(lib.teams.some((t) => t.mode === 'casual')).toBe(true);
		expect(new Set(lib.teams.map((t) => t.format)).size).toBe(STRESS_CONTEXTS.filter((c) => c.mode === 'competitive').length + 1);

		const boxed = lib.boxes.flatMap((b) => b.slots).filter(Boolean);
		expect(boxed).toHaveLength(BOXED_POKEMON);
		expect(lib.boxes.length).toBeGreaterThan(1);
		expect(lib.boxes.every((b) => b.slots.length === BOX_SIZE)).toBe(true);
		expect(lib.boxes.filter((b) => b.slots.some(Boolean)).length).toBe(lib.boxes.length);

		lib.teams.forEach((t) => {
			expect(t.members.length, t.name).toBeGreaterThan(0);
			expect(t.members.length, t.name).toBeLessThanOrEqual(MAX_TEAM_SIZE);
		});
		stress.allSets.forEach((set) => {
			expect(set.moves.length, set.species).toBeGreaterThan(0);
			expect(set.moves.length, set.species).toBeLessThanOrEqual(MAX_MOVES);
			expect(new Set(set.moves).size, set.species).toBe(set.moves.length);
			set.moves.forEach((m) => expect(Dex.moves.get(m).exists, m).toBe(true));
		});

		const uids = stress.allSets.map((x) => x.uid);
		expect(new Set(uids).size).toBe(uids.length);
		expect(new Set(lib.teams.map((t) => t.id)).size).toBe(lib.teams.length);

		expect(normalizeLibrary(clone(lib))).toEqual(lib);

		const again = await buildStressLibrary(stress.seed + 1);
		expect(again.library.teams.map((t) => t.members.map((m) => m.species))).not.toEqual(lib.teams.map((t) => t.members.map((m) => m.species)));
	});
});

describe('every team member is valid for its team', () => {
	it('is a species the team can use, in its evolution line, with moves it can learn at its level', async () => {
		for (const t of lib.teams)
			for (const m of t.members) {
				const label = `${t.name}: ${m.species}`;
				expect(canUseSpecies(t, m.species), label).toBe(true);
				expect(evolutionLine(t, m.species), label).toContain(m.species);
				const pool = new Set<string>((await learnableMoves(t, m.species, m.level)).map((x) => x.name));
				m.moves.forEach((move) => {
					expect(pool.has(move), `${label} - ${move}`).toBe(true);
					expect(getMove(t, move), `${label} - ${move}`).toBeTruthy();
				});
			}
		const anyGen = { mode: 'casual', gen: 9, format: 'casual' } as Team;
		stress.allSets.forEach((set) => expect(getSpecies(anyGen, set.species), set.species).toBeTruthy());
	});

	it('has an ability, item and training the generation allows', () => {
		for (const t of lib.teams) {
			const f = fieldsFor(t);
			const limits = trainingLimits(t);
			const items = new Set<string>(itemsFor(t).map((i) => i.name));
			for (const m of t.members) {
				const label = `${t.name}: ${m.species}`;
				if (f.ability) expect(abilitiesFor(t, m.species).map((a) => a.ability.name), label).toContain(m.ability);
				else expect(m.ability, label).toBe('');
				if (m.item) expect(items.has(m.item), `${label} @ ${m.item}`).toBe(true);
				if (t.mode === 'competitive') {
					expect(evTotal(m), label).toBeLessThanOrEqual(limits.total);
					for (const s of STATS) expect(m.evs[s], label).toBeLessThanOrEqual(limits.perStat);
				}
				if (!f.tera) expect(m.teraType, label).toBe('');
			}
		}
	});

	it('has whole, positive stats that follow its nature', () => {
		lib.teams.forEach((t) =>
			t.members.forEach((m) => {
				const label = `${t.name}: ${m.species} ${m.nature}`;
				const stats = calcStats(t, m)!;
				expect(stats, label).not.toBeNull();
				STATS.forEach((s) => {
					expect(Number.isInteger(stats[s]), label).toBe(true);
					expect(stats[s], label).toBeGreaterThan(0);
				});
				if (m.species === 'Shedinja') expect(stats.hp).toBe(1);
				const n = Dex.natures.get(m.nature);
				if (!fieldsFor(t).nature || !n.plus || !n.minus) return;
				const neutral = calcStats(t, { ...m, nature: 'Hardy' })!;
				expect(stats[n.plus], label).toBeGreaterThanOrEqual(neutral[n.plus]);
				expect(stats[n.minus], label).toBeLessThanOrEqual(neutral[n.minus]);
			})
		);
	});
});

describe('formats and the carousel', () => {
	it('knows every competitive format, and lists species for every tier tab of every team with the top tab filled', () => {
		lib.teams.forEach((t) => {
			if (t.mode === 'competitive') expect(formatInfo(t.format, t.gen), t.format).toBeTruthy();
			const tabs = tierTabs(t);
			expect(tabs.length, t.name).toBeGreaterThan(0);
			const key = (tab: string) => (tab === 'Ubers' && t.format.includes('doubles') ? 'DUber' : tab);
			tabs.forEach((tab) => expect(() => speciesInTier(t, key(tab)), `${t.name} ${tab}`).not.toThrow());
			expect(speciesInTier(t, key(tabs[0])).length, `${t.name} ${tabs[0]}`).toBeGreaterThan(0);
		});
	});
});

describe('Showdown text round-trips the whole library', () => {
	it('exports and re-imports every one of the Pokémon without losing a field, happiness 255 on Frustration included', () => {
		const lost = stress.allSets.flatMap((set) => {
			const text = exportSet(set);
			const again = importSet(text);
			if (!again) return [`${set.species}: did not import\n${text}`];
			if (JSON.stringify(withoutUid(again)) === JSON.stringify(withoutUid(set))) return [];
			return [`${set.species}:\n${text}\n${JSON.stringify(withoutUid(set))}\n${JSON.stringify(withoutUid(again))}`];
		});
		expect(lost, lost.join('\n\n')).toEqual([]);
		const frustrated = newSet('Snorlax', { moves: ['Frustration', 'Rest'], happiness: 255 });
		expect(importSet(exportSet(frustrated))!.happiness).toBe(255);
	});

	it('imports every exported team with the same members in order, alone or from a full backup that keeps names and formats', () => {
		lib.teams.forEach((t) => {
			const { teams, skipped } = importTeams(exportTeam(t), t);
			expect(skipped, t.name).toEqual([]);
			expect(teams, t.name).toHaveLength(1);
			expect(teams[0].members.map(withoutUid), t.name).toEqual(t.members.map(withoutUid));
			expect(teams[0].id).not.toBe(t.id);
		});

		const backup = lib.teams.map((t) => `=== [${t.mode === 'casual' ? `gen${t.gen}` : t.format}] ${t.name} ===\n\n${exportTeam(t)}`).join('\n\n\n');
		const { teams, skipped } = importTeams(backup, { mode: 'competitive', gen: 9, format: 'gen9ou' });
		expect(skipped).toEqual([]);
		expect(teams.map((t) => t.name)).toEqual(lib.teams.map((t) => t.name));
		teams.forEach((t, i) => {
			const src = lib.teams[i];
			if (src.mode === 'competitive') expect(t.format, src.name).toBe(src.format);
			expect(t.gen, src.name).toBe(src.gen);
			expect(t.members.map(withoutUid), src.name).toEqual(src.members.map(withoutUid));
		});
	});

	it('never throws on damaged text, and never invents a Pokémon', () => {
		const text = lib.teams.map(exportTeam).join('\n\n');
		const lines = text.split('\n');
		for (let i = 0; i < 200; i++) {
			const start = (i * 37) % lines.length;
			const chunk = lines.slice(start, start + ((i * 13) % 40)).join('\n');
			const mangled = i % 2 ? chunk.replace(/[aeiou]/g, '') : chunk.split('').reverse().join('');
			expect(() => importTeams(mangled, { mode: 'competitive', gen: 9, format: 'gen9ou' })).not.toThrow();
			expect(() => importSet(mangled)).not.toThrow();
			for (const t of importTeams(mangled, { mode: 'competitive', gen: 9, format: 'gen9ou' }).teams)
				for (const m of t.members) expect(Dex.species.get(m.species).exists).toBe(true);
		}
		expect(importTeams('', { mode: 'competitive', gen: 9, format: 'gen9ou' }).teams).toEqual([]);
		expect(importSet('')).toBeNull();
	});
});

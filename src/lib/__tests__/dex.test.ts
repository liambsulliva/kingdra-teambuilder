import { describe, expect, it } from 'vitest';
import { itemsFor, learnableMoves, searchItems } from '../dex';
import { newTeam } from '../model';

const team = newTeam({ gen: 9, format: 'gen9ou' });
const items = itemsFor(team);

describe('item search', () => {
	it('finds items by name first, then by effect text, and returns every item for an empty query', () => {
		expect(searchItems(items, 'loses 1/10 its max HP').map((i) => i.name)).toContain('Life Orb');
		const hits = searchItems(items, 'orb');
		const byName = hits.filter((i) => i.name.toLowerCase().includes('orb'));
		expect(hits.slice(0, byName.length)).toEqual(byName);
		expect(searchItems(items, '   ')).toHaveLength(items.length);
	});
});

describe('moves by level', () => {
	const moves = async (species: string, level: number) => (await learnableMoves(team, species, level)).map((m) => m.name);

	it('limits level-up moves by level, but never TM, tutor or egg moves', async () => {
		expect(await moves('Garchomp', 5)).not.toContain('Bite');
		expect(await moves('Garchomp', 27)).toContain('Bite');
		expect(await moves('Garchomp', 5)).toContain('Sand Attack');
		expect(await moves('Kingdra', 5)).toContain('Draco Meteor');
	});
});

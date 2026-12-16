import { Dex } from '@pkmn/dex';
import { describe, expect, it } from 'vitest';
import data from '@/lib/data/sprite-data.json';
import { pokeapiId } from '@/lib/sprites';

const formIds = data.formIds as Record<string, number>;

describe('forme art', () => {
	it('uses the art of each forme, not the base form', () => {
		const formes = [
			['Darmanitan-Galar', 'darmanitan-galar-standard'],
			['Darmanitan-Galar-Zen', 'darmanitan-galar-zen'],
			['Tauros-Paldea-Combat', 'tauros-paldea-combat-breed'],
			['Tauros-Paldea-Blaze', 'tauros-paldea-blaze-breed'],
			['Tauros-Paldea-Aqua', 'tauros-paldea-aqua-breed'],
			['Ogerpon-Wellspring', 'ogerpon-wellspring-mask'],
			['Ogerpon-Hearthflame-Tera', 'ogerpon-hearthflame-mask'],
			['Ogerpon-Cornerstone', 'ogerpon-cornerstone-mask'],
			['Indeedee-F', 'indeedee-female'],
			['Basculegion-F', 'basculegion-female'],
			['Meowstic-F', 'meowstic-female'],
			['Oinkologne-F', 'oinkologne-female'],
			['Necrozma-Dusk-Mane', 'necrozma-dusk'],
			['Necrozma-Dawn-Wings', 'necrozma-dawn'],
			['Squawkabilly-Blue', 'squawkabilly-blue-plumage'],
			['Ninetales-Alola', 'ninetales-alola'],
		];
		formes.forEach(([species, pokeapi]) => {
			expect(formIds[pokeapi], pokeapi).toBeGreaterThan(10000);
			expect(pokeapiId(Dex.species.get(species)), species).toBe(formIds[pokeapi]);
		});
	});

	it('falls back to the base form when PokeAPI has no id for the forme', () => {
		expect(pokeapiId(Dex.species.get('Vivillon-Polar'))).toBe(666);
	});
});

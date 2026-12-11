import { effectiveness } from './dex';
import type { Team } from './model';

type Context = Pick<Team, 'mode' | 'gen' | 'format'>;

type Rule = (attack: string, base: number, gen: number) => number;

const immuneTo =
	(type: string, fromGen = 3): Rule =>
	(attack, base, gen) =>
		attack === type && gen >= fromGen ? 0 : base;

const scales =
	(types: string[], by: number): Rule =>
	(attack, base) =>
		types.includes(attack) ? base * by : base;

//* abilities that change the damage a type deals, Dry Skin's extra fire damage is left out
const RULES: Record<string, Rule> = {
	Levitate: immuneTo('Ground'),
	'Earth Eater': immuneTo('Ground'),
	'Flash Fire': immuneTo('Fire'),
	'Well-Baked Body': immuneTo('Fire'),
	'Water Absorb': immuneTo('Water'),
	'Storm Drain': immuneTo('Water', 5),
	'Dry Skin': immuneTo('Water'),
	'Volt Absorb': immuneTo('Electric'),
	'Lightning Rod': immuneTo('Electric', 5),
	'Motor Drive': immuneTo('Electric'),
	'Sap Sipper': immuneTo('Grass'),
	'Thick Fat': scales(['Fire', 'Ice'], 0.5),
	Heatproof: scales(['Fire'], 0.5),
	'Water Bubble': scales(['Fire'], 0.5),
	'Purifying Salt': scales(['Ghost'], 0.5),
	Fluffy: scales(['Fire'], 2),
	'Wonder Guard': (_attack, base) => (base > 1 ? base : 0),
};

/**
 * The multiplier a Pokémon of the defending types takes from an attacking type. Pass its set
 * ability alone, or every ability it could have: then an ability's change counts only when
 * every one of them makes it.
 */
export const damageTaken = (
	team: Context,
	attack: string,
	defend: string[],
	abilities: string[] = []
) => {
	const base = effectiveness(team, attack, defend);
	if (team.gen < 3 || !abilities.length) return base;
	const each = abilities.map(
		(ability) => RULES[ability]?.(attack, base, team.gen) ?? base
	);
	if (each.every((x) => x < base)) return Math.max(...each);
	if (each.every((x) => x > base)) return Math.min(...each);
	return base;
};

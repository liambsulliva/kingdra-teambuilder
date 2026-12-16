import { describe, expect, it } from 'vitest';
import {
	pickAbilities,
	pickTakes,
	sidesOf,
	typeSummary,
} from '../draft/analysis';
import type { Draft } from '../draft/types';
import { damageTaken } from '../matchups';
import { newSet, newTeam } from '../model';

const team = newTeam({ gen: 9, format: 'gen9nationaldex' });
const pick = (species: string, ability?: string) => ({
	key: species,
	species,
	ability,
});

describe('ability-aware matchups', () => {
	it('gives a pick an immunity from its set ability or from every ability it could have, never from only some', () => {
		expect(pickAbilities(team, pick('Rotom-Wash'))).toEqual(['Levitate']);
		expect(pickTakes(team, pick('Rotom-Wash'), 'Ground')).toBe(0);
		expect(pickTakes(team, pick('Gastrodon', 'Storm Drain'), 'Water')).toBe(0);
		expect(pickTakes(team, pick('Gastrodon', 'Sticky Hold'), 'Water')).toBe(1);
		expect(pickTakes(team, pick('Gastrodon'), 'Water')).toBe(1);
		expect(pickTakes(team, pick('Bronzong'), 'Ground')).toBe(2);
		expect(pickTakes(team, pick('Bronzong'), 'Fire')).toBe(2);
	});

	it('halves and doubles damage for the abilities that scale it, and lets only super effective hits through Wonder Guard', () => {
		expect(damageTaken(team, 'Ice', ['Grass', 'Ground'], ['Thick Fat'])).toBe(
			2
		);
		expect(damageTaken(team, 'Fire', ['Normal', 'Fighting'], ['Fluffy'])).toBe(
			2
		);
		expect(damageTaken(team, 'Ghost', ['Rock'], ['Purifying Salt'])).toBe(0.5);
		expect(pickTakes(team, pick('Shedinja'), 'Normal')).toBe(0);
		expect(pickTakes(team, pick('Shedinja'), 'Fire')).toBe(2);
	});

	it('counts set abilities in the type summary', () => {
		const row = (picks: ReturnType<typeof pick>[]) =>
			typeSummary(team, picks).find((r) => r.type === 'Water')!;
		expect(row([pick('Gastrodon')])).toMatchObject({ resist: 0, weak: 0 });
		expect(row([pick('Gastrodon', 'Storm Drain')])).toMatchObject({
			resist: 1,
			weak: 0,
		});
	});

	it("gives a Mega member the Mega's ability, not its base form's set ability", () => {
		const draft = {
			league: { coaches: [], tiers: [] },
			settings: { coach: '' },
			roster: [],
		} as unknown as Draft;
		const charizard = newSet('Charizard', {
			item: 'Charizardite Y',
			ability: 'Blaze',
		});
		const [, battle] = sidesOf(draft, [{ ...team, members: [charizard] }]);
		const [mega] = battle.picks;
		expect(mega).toMatchObject({
			species: 'Charizard-Mega-Y',
			ability: undefined,
		});
		expect(pickAbilities(team, mega)).toEqual(['Drought']);
	});
});

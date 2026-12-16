import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFancyMotion, readLastSelected, readSpriteSet, readTeamView, useStore } from '../store';
import { emptyLibrary } from '../model';

const SIX = ['Pikachu', 'Charizard', 'Lapras', 'Snorlax', 'Gengar', 'Dragonite'];
const reset = () => useStore.getState().hydrate(emptyLibrary());
const team = () => useStore.getState().library.teams[0];
const teamNamed = (name: string) => useStore.getState().library.teams.find((t) => t.name === name)!;

describe('moving members between teams', () => {
	beforeEach(reset);

	it('moves a member with its set, but not onto a full team or its own', () => {
		const s = useStore.getState();
		s.addMember('Garchomp');
		const source = team();
		expect(useStore.getState().moveMemberToTeam(source.members[0].uid, source.id, source.id), 'own team').toBe(false);
		expect(team().members).toHaveLength(1);

		const garchomp = source.members[0];
		s.setMove(garchomp.uid, 0, 'Earthquake');
		s.createTeam({ name: 'Second' });
		s.openTeam(source.id);
		expect(useStore.getState().moveMemberToTeam(garchomp.uid, source.id, teamNamed('Second').id, 0)).toBe(true);
		expect(teamNamed('Team 1').members).toHaveLength(0);
		expect(teamNamed('Second').members).toEqual([{ ...garchomp, moves: ['Earthquake', '', '', ''] }]);

		reset();
		useStore.getState().addMember('Garchomp');
		const home = team();
		useStore.getState().createTeam({ name: 'Second' });
		SIX.forEach((p) => useStore.getState().addMemberToTeam(teamNamed('Second').id, p));
		useStore.getState().openTeam(home.id);
		expect(useStore.getState().moveMemberToTeam(home.members[0].uid, home.id, teamNamed('Second').id), 'full team').toBe(false);
		expect(teamNamed('Team 1').members).toHaveLength(1);
		expect(teamNamed('Second').members).toHaveLength(6);
	});

	it('swaps with the member on the slot it lands on, whether or not the target is full', () => {
		[SIX, ['Pikachu']].forEach((others) => {
			reset();
			const s = useStore.getState();
			s.addMember('Garchomp');
			const source = team();
			const garchomp = source.members[0];
			s.createTeam({ name: 'Second' });
			others.forEach((p) => s.addMemberToTeam(teamNamed('Second').id, p));
			const slot = others.length - 1;
			const displaced = teamNamed('Second').members[slot];
			s.openTeam(source.id);

			const label = `${others.length} on the target`;
			expect(useStore.getState().moveMemberToTeam(garchomp.uid, source.id, teamNamed('Second').id, slot), label).toBe(true);
			expect(teamNamed('Second').members, label).toHaveLength(others.length);
			expect(teamNamed('Second').members[slot], label).toEqual(garchomp);
			expect(teamNamed('Team 1').members, label).toEqual([displaced]);
		});
	});

	it('moves a member as an evolution with the same set, where the target generation has it', () => {
		const s = useStore.getState();
		s.addMember('Charmander');
		const source = team();
		s.updateSet(source.members[0].uid, { name: 'Sparky', level: 80 });
		s.setMove(source.members[0].uid, 0, 'Ember');
		s.createTeam({ name: 'Second' });
		s.openTeam(source.id);
		const before = team().members[0];
		expect(useStore.getState().moveMemberToTeam(before.uid, source.id, teamNamed('Second').id, 0, 'Charmeleon')).toBe(true);
		expect(teamNamed('Team 1').members).toHaveLength(0);
		expect(teamNamed('Second').members).toEqual([{ ...before, species: 'Charmeleon' }]);

		// the card's own stage moves unchanged, as its party sprite would
		reset();
		useStore.getState().addMember('Charmander');
		const own = team().members[0];
		useStore.getState().createTeam({ name: 'Second' });
		useStore.getState().openTeam(team().id);
		expect(useStore.getState().moveMemberToTeam(own.uid, team().id, teamNamed('Second').id, undefined, 'Charmander')).toBe(true);
		expect(teamNamed('Second').members).toEqual([own]);

		reset();
		useStore.getState().addMember('Gabite');
		const gabite = team().members[0];
		useStore.getState().createTeam({ name: 'Old', gen: 3, format: 'gen3ou' });
		useStore.getState().openTeam(team().id);
		expect(useStore.getState().moveMemberToTeam(gabite.uid, team().id, teamNamed('Old').id, undefined, 'Garchomp')).toBe(false);
		expect(team().members).toHaveLength(1);
		expect(teamNamed('Old').members).toHaveLength(0);
	});
});

describe('per-viewer preferences', () => {
	beforeEach(() => localStorage.clear());

	it('default to Black/White sprites, the list and fancy animations, then remember each choice', () => {
		expect(readSpriteSet()).toBe('bw');
		useStore.getState().setSpriteSet('xy');
		expect(useStore.getState().spriteSet).toBe('xy');
		expect(readSpriteSet()).toBe('xy');
		useStore.getState().setSpriteSet('bw');
		expect(readSpriteSet()).toBe('bw');

		expect(readTeamView()).toBe('list');
		useStore.getState().setTeamView('cards');
		expect(useStore.getState().teamView).toBe('cards');
		expect(readTeamView()).toBe('cards');
		useStore.getState().setTeamView('list');
		expect(readTeamView()).toBe('list');

		expect(readFancyMotion()).toBe(true);
		useStore.getState().setFancyMotion(false);
		expect(useStore.getState().fancyMotion).toBe(false);
		expect(readFancyMotion()).toBe(false);
		useStore.getState().setFancyMotion(true);
		expect(readFancyMotion()).toBe(true);
	});

	it('fall back to their defaults when storage cannot be read or holds a damaged record', () => {
		const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('SecurityError');
		});
		try {
			expect(readSpriteSet()).toBe('bw');
			expect(readTeamView()).toBe('list');
			expect(readFancyMotion()).toBe(true);
			expect(readLastSelected()).toEqual({});
		} finally {
			spy.mockRestore();
		}
		['null', '5', '{bad'].forEach((bad) => {
			localStorage.setItem('kingdra.lastSelected', bad);
			expect(readLastSelected(), bad).toEqual({});
		});
	});
});

import { Dex } from '@pkmn/dex';
import { getMove, getSpecies } from '@/lib/dex';
import type { Team } from '@/lib/model';

//* a shared team can hold Pokémon and moves from outside its generation, so both fall back to the whole dex
export const findSpecies = (team: Team, name: string) => {
	const species = getSpecies(team, name) ?? Dex.species.get(name);
	return species.exists ? species : undefined;
};

export const findMoveType = (team: Team, name: string) => {
	const move = getMove(team, name) ?? Dex.moves.get(name);
	return move.exists ? move.type : undefined;
};

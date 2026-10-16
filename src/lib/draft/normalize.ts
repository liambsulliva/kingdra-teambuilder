import { MAX_TEAM_SIZE, newTeam, normalizeSet, uid, type Team } from '../model';
import type { Draft, League, RosterEntry } from './types';

/** A saved draft, checked field by field. Null when it is unusable, which leaves the stock library alone. */
export function normalizeDraft(input: unknown): Draft | null {
	const d = input as Partial<Draft> | null;
	if (!d || typeof d !== 'object' || !d.league || !d.settings || !Array.isArray(d.league.tiers)) return null;
	const league = d.league;
	const teams: Team[] = (Array.isArray(d.teams) ? d.teams : [])
		.filter((t): t is Team => !!t && typeof t === 'object')
		.map((t) => ({
			...newTeam(),
			...t,
			mode: 'competitive' as const,
			gen: 9,
			format: String(d.settings!.format),
			members: (t.members || []).slice(0, MAX_TEAM_SIZE).map((m) => normalizeSet(m)),
		}));
	if (!teams.length) teams.push(newTeam({ name: 'Week 1', format: String(d.settings.format), gen: 9, mode: 'competitive' }));
	return {
		league: d.league as League,
		settings: {
			format: String(d.settings.format),
			points: Number(d.settings.points) || 0,
			teraPoints: Number(d.settings.teraPoints) || 0,
			picks: Number(d.settings.picks) || 0,
			coach: typeof d.settings.coach === 'string' ? d.settings.coach : null,
		},
		roster: (Array.isArray(d.roster) ? d.roster : [])
			.filter((r): r is RosterEntry => !!r && typeof r.species === 'string')
			.map((r) => ({
				uid: r.uid || uid(),
				species: r.species,
				captain: !!r.captain,
				teraType: typeof r.teraType === 'string' ? r.teraType : '',
				// A pick saved before prices were recorded is priced as the sheet has it now, so it raises no suggestion.
				paid: typeof r.paid === 'number' ? r.paid : (league.tiers.find((t) => t.species === r.species)?.points ?? 0),
				planned: !!r.planned,
			})),
		teams,
		openTeamId: teams.some((t) => t.id === d.openTeamId) ? d.openTeamId! : teams[0].id,
		dismissed: d.dismissed && typeof d.dismissed === 'object' ? { ...d.dismissed } : {},
	};
}

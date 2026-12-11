import { readRules, resolveSpecies, rulesSheet } from './league';
import type { Coach, Found, League } from './types';

/** What the Drafteon export script copies. Drafteon's API is undocumented, so every field is read defensively. */
interface DrafteonExport {
	kingdra: 'drafteon';
	version: 1;
	url: string;
	league: Rec;
	season: Rec;
	teams: unknown;
	trades: unknown;
	pokemon: unknown;
	format: Rec | null;
}

type Rec = Record<string, unknown>;

const rec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** A list Drafteon sends as an array or as an object keyed by id. */
const list = (v: unknown): Rec[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []).map(rec);

const isDrafteonExport = (v: unknown): v is DrafteonExport => rec(v).kingdra === 'drafteon';

// Drafteon spells forms as upper-case variants ("PALDEA_AQUA_BREED", "MEGA_X", "FEMALE").
// Own Tempo Rockruff is Rockruff-Dusk, because only it evolves into Lycanroc-Dusk.
const VARIANTS: Record<string, string> = { female: 'F', male: '', 'galar-standard': 'Galar', 'own-tempo': 'Dusk' };

/** The Showdown name for a Drafteon Pokémon, or null. A variant that doesn't resolve never falls back to the base form. */
export function drafteonSpecies(name: string, variant: string) {
	const form = variant.toLowerCase().replace(/[\s_]+/g, '-').replace(/-breed$/, '');
	const suffix = form in VARIANTS ? VARIANTS[form] : form;
	return resolveSpecies(suffix ? `${name}-${suffix}` : name);
}

/** The Draft Mode format a Drafteon format maps to, when it maps to one. */
function formatOf(format: Rec | null) {
	if (!format || str(format.MoveRuleset).toUpperCase() !== 'CHAMPIONS') return null;
	return /nat\s*dex|national dex/i.test(str(format.Name)) ? 'gen9championsnatdexdraft' : 'gen9championsou';
}

/** Coaches and their picks, from each team's roster or else by replaying the season's draft picks and trades in order. */
function readCoaches(data: DrafteonExport, speciesById: Map<string, string | null>) {
	const teams = list(data.teams).map((t) => rec(t.Team ?? t));
	const coachOf = new Map<string, Coach>();
	teams.forEach((t, i) => {
		const user = rec(t.User ?? t.Coach);
		const name = str(user.Username) || str(user.Name) || str(t.TeamName) || str(t.Name) || `Team ${i + 1}`;
		coachOf.set(str(t.ID), { name, picks: [] });
	});
	const owner = new Map<string, string>();
	if (teams.some((t) => Array.isArray(t.RosterPokemon) || Array.isArray(t.RosterPokemonIDs))) {
		for (const t of teams) {
			const ids = [...list(t.RosterPokemon).map((p) => str(p.PokemonID)), ...(Array.isArray(t.RosterPokemonIDs) ? t.RosterPokemonIDs.map(str) : [])];
			for (const id of ids) if (id) owner.set(id, str(t.ID));
		}
	} else {
		const moves = list(data.trades).sort((a, b) => (num(a.OrderNumber) ?? 0) - (num(b.OrderNumber) ?? 0) || str(a.CreatedAt).localeCompare(str(b.CreatedAt)));
		for (const m of moves) {
			const id = str(m.PokemonID);
			const from = str(m.FromTeamID);
			if (!id) continue;
			if (m.FromDraftboardID && m.ToTeamID) owner.set(id, str(m.ToTeamID));
			else if (from && owner.get(id) === from && m.ToTeamID) owner.set(id, str(m.ToTeamID));
			else if (from && owner.get(id) === from && m.ToDraftboardID) owner.delete(id);
		}
	}
	for (const [id, team] of owner) {
		const species = speciesById.get(id);
		if (species) coachOf.get(team)?.picks.push({ species });
	}
	return [...coachOf.values()];
}

/**
 * Markdown rules as plain lines for the Rules tab reader, with `#` headings kept to mark sections. Lines before the first
 * heading count as battle rules, since a short rules page may have no headings at all.
 */
const plainRules = (markdown: string) =>
	`# Battle rules\n${markdown}`
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/[*_`>]/g, '')
		.replace(/^\s*(?:[-+]|\d+\.)\s+/gm, '');
const markdownHeading = (line: string) => (/^#+\s*/.test(line) ? line.replace(/^#+\s*/, '').toLowerCase() : null);

/** Turns a Drafteon export into the draft data Kingdra uses. Throws with a readable message when it isn't one. */
export function parseDrafteon(input: unknown): League {
	if (!isDrafteonExport(input)) throw new Error("This isn't Kingdra's Drafteon export. Run the script on your league's Drafteon page and paste what it copies.");
	const league = rec(input.league);
	const season = rec(input.season);
	const unmatched = new Set<string>();
	const speciesById = new Map<string, string | null>();
	const tiers = new Map<string, number>();
	const banned = new Set<string>();
	for (const p of list(input.pokemon)) {
		const species = drafteonSpecies(str(p.Name), str(p.Variant));
		speciesById.set(str(p.ID), species);
		if (!species) {
			if (str(p.Name)) unmatched.add([str(p.Name), str(p.Variant)].filter(Boolean).join(' '));
			continue;
		}
		const points = num(p.Points);
		if (str(p.State).toUpperCase() === 'BANNED') banned.add(species);
		else if (points !== null && !tiers.has(species)) tiers.set(species, points);
	}
	if (!tiers.size) throw new Error("Kingdra couldn't find the league's draft pool in this export. Run the script again from the league's Draft Pool page.");
	const { rules } = readRules(rulesSheet('Drafteon rules', plainRules(str(league.RulesMarkdown))), markdownHeading);
	const format = formatOf(input.format);
	if (format) {
		rules.format = format;
		rules.enforced.unshift(`Drafteon format: ${str(input.format?.Name)}`);
	}
	for (const species of banned) rules.custom.push(`-${species}`);
	const found = (value: number | null): Found[] => (value !== null && value > 0 ? [{ value, where: 'Drafteon season settings' }] : []);
	const leagueId = str(league.ID) || /lea_[a-z0-9]+/i.exec(str(input.url))?.[0] || '';
	return {
		source: { kind: 'drafteon', leagueId, url: str(input.url) || `https://drafteon.com/leagues/${leagueId}/draftpool` },
		title: [str(league.Name), str(season.Name)].filter(Boolean).join(' · '),
		syncedAt: Date.now(),
		tiers: [...tiers].map(([species, points]) => ({ species, points })).sort((a, b) => b.points - a.points || a.species.localeCompare(b.species)),
		banned: [...banned],
		complexBans: [],
		coaches: readCoaches(input, speciesById),
		budget: { points: found(num(season.DraftBudget)), picks: found(num(season.MaxTeamDraftCount)) },
		rules: { ...rules, custom: [...new Set(rules.custom)] },
		unmatched: [...unmatched],
	};
}

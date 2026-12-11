/**
 * Pasted into the browser console on a Drafteon league page. It reads the league through Drafteon's own API with the
 * viewer's session and copies only the fields Kingdra reads, so Kingdra never holds a Drafteon login.
 * It takes `copy` before the first await, because the console drops that helper once the pasted line has run.
 */
export const DRAFTEON_SCRIPT = `(async () => {
	const toClipboard = copy;
	const id = (location.pathname.match(/\\/leagues\\/(lea_[a-z0-9]+)/i) || [])[1];
	if (location.hostname !== 'drafteon.com' || !id) throw new Error('Open your league on drafteon.com, then run this again.');
	const get = async (path) => {
		const res = await fetch('/api/' + path, { credentials: 'include' });
		if (res.status === 401) throw new Error('Sign in to Drafteon first.');
		if (!res.ok) throw new Error('Drafteon answered ' + res.status + ' for ' + path + '.');
		return (await res.json()).Data;
	};
	const maybe = (path) => get(path).catch(() => null);
	const all = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []);
	const league = await get('leagues/' + id);
	const order = (s) => s.Number ?? s.SeasonNumber ?? (Date.parse(s.CreatedAt) || 0);
	const latest = all(await get('leagues/' + id + '/seasons')).sort((a, b) => order(b) - order(a))[0];
	if (!latest) throw new Error('This league has no season yet.');
	const base = 'leagues/' + id + '/seasons/' + latest.ID;
	const [season, teams, trades, formats, whoami] = await Promise.all([get(base), get(base + '/teams'), maybe(base + '/trades'), maybe('public/formats'), maybe('whoami')]);
	const board = season.Draftboard || {};
	const boardId = season.DraftboardID || board.ID;
	const pokemon = all(board.Pokemon).length ? all(board.Pokemon) : boardId ? all(await get('draftboards/' + boardId + '/pokemon')) : [];
	const formatId = board.FormatID || season.FormatID || league.FormatID;
	const format = all(formats).find((f) => f.ID === formatId);
	const myId = whoami?.User?.ID ?? whoami?.ID;
	const mine = myId && all(teams).find((t) => t.Manager?.ID === myId);
	const out = JSON.stringify({
		kingdra: 'drafteon',
		version: 1,
		url: location.origin + '/leagues/' + id + '/draftpool',
		league: { ID: league.ID, Name: league.Name, RulesMarkdown: league.RulesMarkdown },
		season: { ID: season.ID, Name: season.Name, DraftBudget: season.DraftBudget, MaxTeamDraftCount: season.MaxTeamDraftCount },
		teams: all(teams).map((t) => ({ ID: t.ID, TeamName: t.TeamName, Manager: { Username: t.Manager?.Username } })),
		myTeamID: mine ? mine.ID : null,
		trades: all(trades).map((t) => ({ PokemonID: t.PokemonID, FromDraftboardID: t.FromDraftboardID, FromTeamID: t.FromTeamID, ToTeamID: t.ToTeamID, ToDraftboardID: t.ToDraftboardID, OrderNumber: t.OrderNumber, CreatedAt: t.CreatedAt })),
		pokemon: pokemon.map((p) => ({ ID: p.ID, Name: p.Name, Variant: p.Variant, State: p.State, Points: p.Points })),
		format: format ? { Name: format.Name, MoveRuleset: format.MoveRuleset } : null,
	});
	try {
		toClipboard(out);
	} catch {
		console.log(out);
		return console.log('Kingdra could not copy the league. Press Copy at the end of the text above, then paste it into Kingdra.');
	}
	console.log('Kingdra: copied ' + pokemon.length + ' Pokémon, ' + all(teams).length + ' teams and ' + (trades ? all(trades).filter((t) => t.PokemonID).length + ' picks and trades' : 'no picks, because Drafteon would not share them') + '. Paste them into Kingdra.');
})().catch((e) => console.error('Kingdra export failed: ' + e.message));`;

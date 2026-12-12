'use client';

import { IconButton } from '@/components/ui/IconButton';
import type { IconName } from '@/components/ui/Icon';
import { Workspace } from '@/components/workspace/Workspace';
import { fieldsFor } from '@/lib/dex';
import { useOpenTeam, useSelectedMember, useStore, type InspectorView } from '@/lib/store';
import { StatsView } from './StatsView';
import { MovesView } from './MovesView';
import { AbilityView, DetailsView, ItemView, LevelView, NatureView, TeraView } from './Pickers';
import { MatchupsView } from './AnalysisViews';
import { LocationsView, PokedexView } from './PokedexViews';
import { TypeView } from './TypeView';
import { TYPE_COLORS } from '@/components/ui/TypeBadge';

/**
 * Right panel. Views swap instantly by design: no transition here. In the merged
 * (tablet) layout the workspace is its first tab, so the card and party live here too.
 */
export function Inspector() {
	const team = useOpenTeam();
	const member = useSelectedMember();
	const view = useStore((s) => s.inspector);
	const merged = useStore((s) => s.merged);
	const setInspector = useStore((s) => s.setInspector);
	const typeTab = useStore((s) => s.typeTab);
	const casual = team.mode === 'casual';
	const fields = fieldsFor(team);
	// Each key row on the card has a tab of its own too, shown only where the format has that field.
	const editors: [InspectorView, IconName, string, boolean][] = [
		['level', 'level', 'Level', fields.level],
		['ability', 'ability', 'Ability', fields.ability],
		['item', 'item', 'Item', fields.item],
		['nature', 'nature', 'Nature', fields.nature],
		['tera', 'tera', 'Tera', fields.tera],
		['moves', 'moves', 'Moves', true],
	];
	const shown = editors.filter(([, , , on]) => on).map(([v, icon, label]) => [v, icon, label] as [InspectorView, IconName, string]);
	const views: [InspectorView, IconName, string][] = casual
		? [['pokedex', 'pokedex', 'Pokédex'], ['locations', 'locations', 'Locations'], ...shown, ['matchups', 'matchups', 'Matchups']]
		: [['stats', 'stats', 'Stats'], ...shown, ['matchups', 'matchups', 'Matchups'], ['details', 'details', 'Details']];
	// Merged: the card comes first.
	const tabs: [InspectorView, IconName, string][] = merged ? [['card', 'party', 'Party and card'], ...views] : views;
	const needsMember = (v: InspectorView) => v !== 'team' && v !== 'card';
	// team analysis stands in for the card, from the team's controls, so with no member on the card an editor tab stays selected over a prompt
	const home: InspectorView = merged ? 'card' : tabs[0][0];
	const current: InspectorView = (view === 'card' && !merged) || view === 'team' || (needsMember(view) && !member && merged) ? home : view;

	const strip = (
		<div className='flex min-h-[48px] shrink-0 flex-wrap items-center gap-0.5 border-b border-line px-4 py-1'>
			{tabs.map(([v, icon, label]) => (
				<IconButton
					key={v}
					icon={icon}
					label={label}
					selected={!typeTab && current === v}
					disabled={needsMember(v) && !member}
					onClick={() => setInspector(v)}
				/>
			))}
			{typeTab && (
				<button type='button' aria-label={`${typeTab.type} type`} aria-pressed className='squishy inline-flex size-8 items-center justify-center rounded-lg bg-accent-soft'>
					<span className='size-3.5 rounded' style={{ backgroundColor: TYPE_COLORS[typeTab.type] }} />
				</button>
			)}
		</div>
	);

	if (typeTab)
		return (
			<aside aria-label='Inspector' className='flex min-h-0 flex-1 flex-col'>
				{strip}
				<div className='min-h-0 flex-1 overflow-y-auto px-6 py-5'>
					<TypeView team={team} type={typeTab.type} />
				</div>
			</aside>
		);

	if (current === 'card')
		return (
			<aside aria-label='Inspector' className='flex min-h-0 flex-1 flex-col'>
				{strip}
				<Workspace />
			</aside>
		);

	let body: React.ReactNode = null;
	if (!member) body = <p className='text-base text-muted'>Pick a party member.</p>;
	else {
		const props = { team, member };
		body = {
			stats: <StatsView {...props} />,
			moves: <MovesView key={member.uid} {...props} />,
			ability: <AbilityView {...props} />,
			item: <ItemView {...props} />,
			nature: <NatureView {...props} />,
			tera: <TeraView {...props} />,
			level: <LevelView {...props} />,
			details: <DetailsView {...props} />,
			matchups: <MatchupsView {...props} />,
			pokedex: <PokedexView {...props} />,
			locations: <LocationsView {...props} />,
		}[current as Exclude<InspectorView, 'team' | 'card'>];
	}

	return (
		<aside aria-label='Inspector' className='flex min-h-0 flex-1 flex-col'>
			{strip}
			<div className='min-h-0 flex-1 overflow-y-auto px-6 py-5'>{body}</div>
		</aside>
	);
}

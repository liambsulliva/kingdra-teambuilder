'use client';

import { useDraggable, useDroppable } from '@dnd-kit/core';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { IconButton } from '@/components/ui/IconButton';
import { Icon } from '@/components/ui/Icon';
import { TypeBadge } from '@/components/ui/TypeBadge';
import { PokemonIcon, PokemonSprite } from '@/components/pokemon/PokemonIcon';
import { defaultAbility, evolutionLine, fieldsFor, getMove, getNature, getSpecies } from '@/lib/dex';
import { exportSet, smogonPatch, type SmogonSet } from '@/lib/showdown';
import { supportFor, type SupportGroup } from '@/lib/support';
import { MAX_MOVES, type PokemonSet, type Team } from '@/lib/model';
import { SmogonSetDialog } from '@/components/workspace/SmogonSetDialog';
import { NatureText } from '@/components/inspector/StatsView';
import { hopAndSwap } from '@/components/motion/choreography';
import { useIsMobile } from '@/lib/hooks';
import { useStore, type InspectorView } from '@/lib/store';
import { teamRefusal } from '@/lib/draft/draft';

const NO_PROBLEMS: string[] = [];
const problemsFor = (problems: string[], words: string[]) => problems.filter((p) => words.some((w) => w && p.toLowerCase().includes(w.toLowerCase())));

export function ExpandedCard({ team, member }: { team: Team; member: PokemonSet }) {
	const species = getSpecies(team, member.species);
	const inspector = useStore((s) => s.inspector);
	const activeSlot = useStore((s) => s.activeMoveSlot);
	const setInspector = useStore((s) => s.setInspector);
	const setMatchupType = useStore((s) => s.setMatchupType);
	const setDialog = useStore((s) => s.setDialog);
	const updateSet = useStore((s) => s.updateSet);
	const [sets, setSets] = useState<Record<string, SmogonSet> | null>(null);
	const [support, setSupport] = useState<SupportGroup[]>([]);
	// Touch has no hover: a tap shows a support group's moves, and any other tap hides them.
	const [tapped, setTapped] = useState<string | null>(null);
	const movesRef = useRef<HTMLDivElement>(null);
	const isStacked = useIsMovesStacked(movesRef, member.moves.join());
	useEffect(() => {
		if (!tapped) return;
		const close = (e: PointerEvent) => !(e.target as Element).closest?.('[data-support]') && setTapped(null);
		window.addEventListener('pointerdown', close);
		return () => window.removeEventListener('pointerdown', close);
	}, [tapped]);
	const toast = useStore((s) => s.toast);
	const draftMode = useStore((s) => s.draftMode);
	const problems = useStore((s) => s.validation[team.id]?.byMember[member.uid] ?? NO_PROBLEMS);
	const fields = fieldsFor(team);
	const mobile = useIsMobile();
	// Inline legality flags beside rows and moves are for the desktop card. A phone lists its issues under the moves instead.
	const flagOn = (words: string[]) => (mobile ? [] : problemsFor(problems, words));
	const line = evolutionLine(team, member.species);
	const nature = getNature(team, member.nature);
	// An unset Tera type defaults to the Pokémon's first type.
	const teraType = member.teraType || species?.types[0];

	// Keyed on the team's context, not the team object, so an edit to this member does not look it up again.
	const { mode, gen, format } = team;
	useEffect(() => {
		let live = true;
		supportFor({ mode, gen, format } as Team, member.species, member.level).then((groups) => live && setSupport(groups)).catch(() => live && setSupport([]));
		return () => {
			live = false;
		};
	}, [mode, gen, format, member.species, member.level]);

	const rows: { view: InspectorView; label: string; value: string; empty: string; flag: string[] }[] = [];
	if (fields.level) rows.push({ view: 'level', label: 'Level', value: String(member.level), empty: '', flag: flagOn(['level']) });
	if (fields.ability) rows.push({ view: 'ability', label: 'Ability', value: member.ability, empty: 'Choose an ability', flag: flagOn(['ability', member.ability]) });
	if (fields.item) rows.push({ view: 'item', label: 'Item', value: member.item, empty: 'No item', flag: flagOn(['item', member.item]) });
	if (fields.nature) rows.push({ view: 'nature', label: 'Nature', value: member.nature, empty: 'Neutral', flag: [] });
	if (fields.tera) rows.push({ view: 'tera', label: 'Tera', value: member.teraType, empty: species?.types[0] ?? 'Choose a type', flag: flagOn(['tera']) });

	const applySet = (name: string, set: SmogonSet) => {
		updateSet(member.uid, smogonPatch(set, defaultAbility(team, member.species)));
		setSets(null);
		toast('success', `Loaded the Smogon ${name} set`);
	};
	const loadSmogon = async () => {
		const format = team.mode === 'casual' ? `gen${team.gen}ou` : team.format;
		try {
			const res = await fetch(`/api/sets?format=${format}&species=${encodeURIComponent(member.species)}`);
			const found = ((await res.json()).sets ?? {}) as Record<string, SmogonSet>;
			if (!Object.keys(found).length) return toast('error', `No Smogon set for ${member.species} in this format`);
			setSets(found);
		} catch {
			toast('error', "Couldn't load Smogon sets");
		}
	};

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(exportSet(member));
			toast('success', `${member.name || member.species} copied as Showdown text`);
		} catch {
			toast('error', "Couldn't copy to the clipboard");
		}
	};

	return (
		<div className='relative w-full [container-type:inline-size]'>
		{/* a card wide enough for two one-line move cells beside the 262px details puts the 2×2 moves there, and a `card-rows` window stacks them beside the details in one column of one-line cells, its bottom level with Support */}
		<section aria-label={`${member.name || member.species} set`} className='flex w-full max-w-[580px] flex-col [@container(min-width:620px)]:grid [@container(min-width:620px)]:max-w-none [@container(min-width:620px)]:grid-cols-[minmax(262px,max-content)_minmax(350px,1fr)] [@container(min-width:620px)]:grid-rows-[auto_auto_auto_1fr] [@container(min-width:620px)]:content-start [@container(min-width:620px)]:gap-x-2 card-rows:grid card-rows:max-w-none card-rows:!grid-cols-[minmax(0,230px)_minmax(120px,1fr)] card-rows:!grid-rows-[auto_1fr_auto] card-rows:content-start card-rows:gap-x-2'>
			{/* pl-2: the sprite lines up with the key row labels below. */}
			{/* under 400px of card the name drops below the member actions instead of breaking mid-word beside them */}
			<div className={`flex gap-4 pl-2 md:gap-6 [@container(max-width:399px)]:pt-10 [@container(min-width:620px)]:col-span-2 card-rows:col-span-2 ${draftMode ? 'mb-4' : 'mb-6'}`}>
				{/* Top-aligned: the sprite's top edge lines up with the name's. */}
				<div data-card-sprite className='flex size-[72px] shrink-0 items-start justify-center self-start md:size-[96px]'>
					<PokemonSprite species={member.species} shiny={member.shiny} size={mobile ? 72 : 96} />
				</div>
				<div className='flex min-w-0 flex-1 flex-col gap-2.5'>
					{/* The name, number and species share one line, and a long name wraps inside it instead of being cut off. */}
					<div className='flex items-end gap-x-2 [@container(min-width:400px)]:max-md:pr-[98px] [@container(min-width:400px)]:md:w-max [@container(min-width:400px)]:md:max-w-[calc(100cqw_-_215px)]'>
						<h2 className='min-w-0 pb-0.5 [overflow-wrap:anywhere] font-head text-[24px] font-semibold leading-7 tracking-[-0.02em] md:text-[32px] md:leading-9 [@container(max-width:479px)]:md:text-[24px] [@container(max-width:479px)]:md:leading-7'>{member.name || member.species}</h2>
						<span className='shrink-0 font-mono text-2xs text-muted'>#{species?.num ?? '?'}</span>
						{member.name && <span className='shrink-0 text-xs text-muted'>{member.species}</span>}
					</div>
					<div className='flex items-center gap-1'>
						{(species?.types ?? []).map((t) => (
							<TypeBadge key={t} type={t} onClick={() => setMatchupType(t)} />
						))}
						{fields.shiny && (
							<IconButton icon='shiny' label={member.shiny ? 'Shiny' : 'Not shiny'} selected={member.shiny} onClick={() => updateSet(member.uid, { shiny: !member.shiny })} className='!size-5' />
						)}
					</div>
					<div className='-mb-0.5 flex items-start gap-3 pt-1'>
						{line.map((name) => (
							<EvolutionStep key={name} team={team} member={member} name={name} />
						))}
					</div>
				</div>
			</div>

			{rows.length > 0 && (
				<div className='flex flex-col'>
					{rows.map((r) => {
						const active = inspector === r.view;
						return (
							<button
								key={r.view}
								type='button'
								data-key-row={r.view}
								onClick={() => setInspector(r.view)}
								className='squishy group flex h-7 items-center gap-3 rounded px-2 text-left hover:bg-hover card-rows:gap-2'
							>
								<span className='w-16 shrink-0 text-xs text-muted card-rows:w-14'>{r.label}</span>
								<span className={`flex min-w-0 flex-1 items-center truncate text-base font-medium ${active ? 'text-accent' : r.value ? 'text-fg' : 'text-muted'}`}>
									{r.view === 'nature' && nature ? (
										<NatureText name={nature.name} plus={nature.plus} minus={nature.minus} />
									) : r.view === 'tera' && teraType ? (
										// Tera is shown as its type badge, the same as on the type row and in the Tera picker.
										<TypeBadge type={teraType} />
									) : (
										r.value || r.empty
									)}
								</span>
								{r.flag.length > 0 && (
									<span title={r.flag.join('\n')} className='text-danger'>
										<Icon name='warning' />
									</span>
								)}
								<Icon name='chevron-right' className={`text-muted ${active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`} />
							</button>
						);
					})}
				</div>
			)}

			{/* a wide pane keeps the Moves label, Load and Support under the details on the left, and the move cells on the right */}
			<div className='flex flex-col gap-2 [@container(min-width:620px)]:contents card-rows:contents'>
				<div className='flex flex-col [@container(min-width:620px)]:col-start-1 card-rows:col-start-1'>
					<div className='flex flex-wrap items-center gap-x-3 gap-y-1.5 pl-2 min-h-7'>
						<span className='text-xs text-muted'>Moves</span>
						<button type='button' onClick={loadSmogon} className='text-xs font-medium text-muted hover:text-fg'>
							Load Smogon Set
						</button>
						<SmogonSetDialog species={member.name || member.species} sets={sets} onPick={applySet} onClose={() => setSets(null)} />
					</div>
					{support.length > 0 && (
						<div className='relative z-20 flex flex-wrap items-center gap-1.5 pl-2 min-h-7'>
							{/* The row is its own layer (z-20), so an open tooltip sits above the move cells. On a wide pane or in a card-rows window it opens upward, so the hidden tooltip adds no scroll height under the card. */}
							<span className='mr-1 text-xs text-muted'>Support</span>
							{support.map((g) => (
								<span
									key={g.name}
									tabIndex={0}
									data-support
									aria-expanded={mobile ? tapped === g.name : undefined}
									onClick={mobile ? () => setTapped((t) => (t === g.name ? null : g.name)) : undefined}
									className='group/support relative inline-flex h-5 items-center rounded border border-line px-1.5 text-2xs text-muted hover:text-fg'
								>
									{g.name}
									<span
										role='tooltip'
										className={`pointer-events-none absolute left-0 top-6 z-50 [@container(min-width:620px)]:bottom-6 [@container(min-width:620px)]:top-auto card-rows:bottom-6 card-rows:top-auto w-max max-w-[260px] rounded bg-fg px-2 py-1 text-xs leading-5 text-bg opacity-0 transition-opacity duration-150 group-hover/support:opacity-100 group-focus-visible/support:opacity-100 ${mobile ? (tapped === g.name ? 'opacity-100' : 'hidden') : 'max-md:hidden'}`}
									>
										{g.moves.join(', ')}
									</span>
								</span>
							))}
						</div>
					)}
				</div>
				<div ref={movesRef} className={`grid grid-cols-2 [@container(max-width:459px)]:grid-cols-1 gap-2 card-rows:col-start-2 card-rows:row-span-2 card-rows:row-start-2 card-rows:!grid-cols-1 card-rows:!grid-rows-[repeat(4,1fr)] card-rows:!gap-1.5 [@container(min-width:620px)]:col-start-2 [@container(min-width:620px)]:row-span-2 [@container(min-width:620px)]:row-start-2 ${draftMode ? '[@container(min-width:620px)]:grid-rows-2' : '[@container(min-width:620px)]:content-start'}`}>
					{Array.from({ length: MAX_MOVES }, (_, i) => (
						<MoveCell
							key={i}
							team={team}
							slot={i}
							move={member.moves[i] ?? ''}
							active={inspector === 'moves' && activeSlot === i}
							flagged={!!member.moves[i] && flagOn([member.moves[i]]).length > 0}
							onClick={() => setInspector('moves', i)}
							isStretched={draftMode}
							isStacked={isStacked}
						/>
					))}
				</div>
				{/* On a phone the legality issues sit here, under the moves, instead of beside each row and move. */}
				{mobile && problems.length > 0 && (
					<div className='flex flex-col gap-1.5 pt-1'>
						<span className='text-xs text-muted'>Legality</span>
						{problems.map((p, i) => (
							<span key={i} className='flex items-start gap-2 text-xs'>
								<Icon name='warning' className='mt-px shrink-0 text-danger' />
								{p}
							</span>
						))}
					</div>
				)}
			</div>
		</section>
		<div className='absolute right-0 top-0 flex'>
			<IconButton icon='export' label='Copy set as Showdown text' onClick={copy} />
			<IconButton icon='import' label='Paste a Showdown set' onClick={() => setDialog('importSet')} />
			<span className='ml-2 flex'>
				<IconButton icon='trash' label={`Delete ${member.name || member.species}`} tone='danger' tooltipAlign='end' onClick={() => setDialog('deleteMember')} />
			</span>
		</div>
		</div>
	);
}

/**
 * One stage of the evolution line. Click switches the card to it. Drag it onto
 * another team's card to move the member there as that stage.
 */
function EvolutionStep({ team, member, name }: { team: Team; member: PokemonSet; name: string }) {
	const changeSpecies = useStore((s) => s.changeSpecies);
	const current = name === member.species;
	// In Draft Mode a stage is only reachable when it is on the roster too.
	const gated = useStore((s) => (!current && s.draftMode && s.library.draft ? teamRefusal(s.library.draft, name) : null));
	// The stage the card is on drags too: it moves the Pokémon itself, as its party sprite does.
	const { setNodeRef, listeners, attributes, isDragging } = useDraggable({
		id: `evolution:${member.uid}:${name}`,
		data: { kind: 'evolution', uid: member.uid, species: name, teamId: team.id },
		disabled: !!gated,
	});
	return (
		<button
			ref={setNodeRef}
			type='button'
			{...attributes}
			{...listeners}
			// Keyboard keeps its click: the drag sensor would otherwise take Enter and Space.
			onKeyDown={undefined}
			aria-disabled={gated ? true : undefined}
			onClick={current || gated ? undefined : () => hopAndSwap(document.querySelector('[data-card-sprite]'), () => changeSpecies(member.uid, name))}
			className={`bounce-host drag-source group flex flex-col items-center gap-1 ${gated ? 'cursor-not-allowed' : current ? 'cursor-grab' : 'cursor-pointer'} ${isDragging ? 'opacity-40' : ''}`}
			title={gated ?? (current ? `Drag onto another team to move ${member.name || name} there` : `Drag onto another team to move it there as ${name}`)}
		>
			<PokemonIcon species={name} className={`bounce-glyph ${gated ? 'opacity-40 grayscale' : ''}`} />
			<span className={`h-0.5 w-5 rounded-full ${current ? 'bg-accent' : 'bg-transparent'}`} />
			<span className={`text-xs ${current ? 'text-fg' : 'text-muted group-hover:text-fg'}`}>{name}</span>
		</button>
	);
}

/** `isStretched`: on a wide pane the cell fills its grid row, so the grid never pushes the rows beside it apart. An unstretched cell matches its height beside the three draft key rows. */
function MoveCell({ team, slot, move, active, flagged, onClick, isStretched = false, isStacked = false }: { team: Team; slot: number; move: string; active: boolean; flagged: boolean; onClick: () => void; isStretched?: boolean; isStacked?: boolean }) {
	const { setNodeRef, isOver, active: dragging } = useDroppable({ id: `moveslot:${slot}`, data: { kind: 'moveslot', slot } });
	const { setNodeRef: dragRef, listeners, attributes, isDragging } = useDraggable({
		id: `moveslot-drag:${slot}`,
		data: { kind: 'move', move, type: getMove(team, move)?.type, slot },
		disabled: !move,
	});
	const data = move ? getMove(team, move) : null;
	const dropping = dragging?.data.current?.kind === 'move';
	const over = isOver && dropping;
	return (
		<button
			ref={(el) => {
				setNodeRef(el);
				dragRef(el);
			}}
			type='button'
			{...listeners}
			{...attributes}
			data-move-slot={slot}
			onClick={onClick}
			className={`drag-source flex min-h-14 flex-col justify-center gap-1 squishy rounded-md px-3 py-1.5 text-left max-[400px]:px-2 ${isStretched ? '[@container(min-width:620px)]:h-auto' : '[@container(min-width:620px)]:h-[4.125rem]'} [@container(min-width:620px)]:px-4 card-rows:!h-auto card-rows:min-h-0 ${isStacked ? 'card-rows:gap-0.5' : 'card-rows:flex-row card-rows:items-center card-rows:justify-between card-rows:gap-x-2'} card-rows:py-1 card-rows:!px-2.5 ${isDragging ? 'opacity-40' : ''} ${
				over ? 'border border-dashed border-accent bg-accent-soft' : move ? (active ? 'border-[1.5px] border-accent' : 'border border-line hover:border-line-strong') : `border border-dashed ${dropping ? 'border-accent' : 'border-line-strong'} hover:bg-hover`
			}`}
		>
			<span className='sr-only'>{move ? `Move ${slot + 1}: ` : `Move ${slot + 1}: empty. `}</span>
			{move ? (
				<>
					<span data-move-name className='flex w-max items-center gap-x-1.5 text-base font-medium'>
						<span className='whitespace-nowrap'>{move}</span>
						{flagged && <Icon name='warning' className='shrink-0 text-danger' />}
						{/* the badge sits left of the name as in the games, order-first keeps the name first for screen readers, and the name never wraps */}
						{data && <span className='order-first flex shrink-0'><TypeBadge type={data.type} /></span>}
					</span>
					<span data-move-meta className='w-max whitespace-nowrap text-xs text-muted card-rows:shrink-0'>{data ? `${data.category}${data.basePower ? ` - ${data.basePower}` : ''}` : 'Unknown move'}</span>
					<span className='sr-only'>. Change</span>
				</>
			) : (
				<span className={`flex items-center gap-1.5 text-base font-medium ${over ? 'text-accent' : 'text-muted'}`}>
					<Icon name='plus' />
					{over ? `Drop to set move ${slot + 1}` : 'Add move'}
				</span>
			)}
		</button>
	);
}

/** True when any move cell is too narrow for its name and category on one line, so every cell puts the category under the name. */
function useIsMovesStacked(ref: RefObject<HTMLDivElement | null>, moves: string) {
	const [isStacked, setIsStacked] = useState(false);
	useLayoutEffect(() => {
		const grid = ref.current;
		if (!grid) return;
		//* w-max keeps the name and category at their one-line widths in either layout, so the measure never flips back and forth
		const measure = () => {
			const cells = [...grid.querySelectorAll<HTMLElement>('[data-move-slot]')];
			setIsStacked(
				cells.some((cell) => {
					const name = cell.querySelector<HTMLElement>('[data-move-name]');
					const meta = cell.querySelector<HTMLElement>('[data-move-meta]');
					if (!name || !meta) return false;
					const style = getComputedStyle(cell);
					const room = cell.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
					return name.offsetWidth + meta.offsetWidth + 8 > room;
				}),
			);
		};
		const observer = new ResizeObserver(measure);
		observer.observe(grid);
		grid.querySelectorAll('[data-move-name], [data-move-meta]').forEach((el) => observer.observe(el));
		measure();
		return () => observer.disconnect();
	}, [ref, moves]);
	return isStacked;
}

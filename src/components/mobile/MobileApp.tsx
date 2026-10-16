'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Icon, type IconName } from '@/components/ui/Icon';
import { IconButton } from '@/components/ui/IconButton';
import { SearchField, Select, Tab } from '@/components/ui/controls';
import { TypeBadge } from '@/components/ui/TypeBadge';
import { PokemonIcon } from '@/components/pokemon/PokemonIcon';
import { Account, DraftToggle, Logo, MotionToggle, SpriteToggle, useTheme } from '@/components/shell/Header';
import { TeamLibrary } from '@/components/library/TeamLibrary';
import { Workspace } from '@/components/workspace/Workspace';
import { Inspector } from '@/components/inspector/Inspector';
import { CandidateCard, emptyMessage, ROLE_OPTIONS, SEARCH_PLACEHOLDER, SUPPORT_OPTIONS, tierTabs, useCandidates } from '@/components/browse/BottomPanel';
import { BoxCell } from '@/components/browse/BoxDrawer';
import { PartyRow } from '@/components/workspace/PartyRow';
import { BoardCard, MobileBoard, useBoard } from '@/components/draft/DraftBoard';
import { DraftSyncView } from '@/components/draft/DraftSyncView';
import { formatLabel, getSpecies } from '@/lib/dex';
import { useOpenTeam, useSelectedMember, useStore } from '@/lib/store';

type TabId = 'teams' | 'party' | 'browse';

/** Bottom sheet that springs up and can be dragged down to dismiss. `onExited` runs once it has slid away. */
export function Sheet({ open, onClose, onExited, children, label, fixed = false }: { open: boolean; onClose: () => void; onExited?: () => void; children: React.ReactNode; label: string; fixed?: boolean }) {
	return (
		<AnimatePresence onExitComplete={onExited}>
			{open && (
				<>
					<motion.div key='scrim' className='fixed inset-0 z-40 bg-fg/20' initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
					<motion.div
						key='sheet'
						role='dialog'
						aria-label={label}
						className={`fixed inset-x-0 bottom-0 z-50 flex ${fixed ? 'h-[80dvh]' : 'max-h-[80dvh]'} flex-col rounded-t-2xl border border-line bg-bg`}
						initial={{ y: '100%' }}
						animate={{ y: 0 }}
						exit={{ y: '100%' }}
						transition={{ type: 'spring', stiffness: 420, damping: 36 }}
						drag='y'
						dragConstraints={{ top: 0, bottom: 0 }}
						dragElastic={{ top: 0, bottom: 0.6 }}
						onDragEnd={(_, info) => (info.offset.y > 100 || info.velocity.y > 600) && onClose()}
					>
						<div className='flex justify-center py-2'>
							<span className='h-1 w-9 rounded-full bg-line' />
						</div>
						<div className='min-h-0 flex-1 overflow-y-auto overflow-x-hidden'>{children}</div>
					</motion.div>
				</>
			)}
		</AnimatePresence>
	);
}

function MemberActions() {
	const uid = useStore((s) => s.mobileActionUid);
	const close = () => useStore.setState({ mobileActionUid: null });
	const team = useOpenTeam();
	const member = team.members.find((m) => m.uid === uid);
	const species = member ? getSpecies(team, member.species) : null;
	const draftMode = useStore((x) => x.draftMode);
	const s = useStore.getState();
	const action = (icon: IconName, label: string, run: () => void, danger?: boolean) => (
		<button type='button' onClick={() => { run(); close(); }} className={`flex h-12 w-full items-center gap-3 rounded-lg px-3 text-base font-medium hover:bg-hover ${danger ? 'text-danger' : ''}`}>
			<Icon name={icon} />
			{label}
		</button>
	);
	return (
		<Sheet open={!!member} onClose={close} label='Pokémon actions'>
			{member && (
				<div className='flex flex-col gap-1 px-4 pb-8'>
					<div className='flex items-center gap-3 pb-2'>
						<PokemonIcon species={member.species} />
						<div className='flex flex-col gap-1'>
							<span className='text-base font-semibold'>{member.name || member.species}</span>
							<span className='flex gap-1'>{species?.types.map((t) => <TypeBadge key={t} type={t} />)}</span>
						</div>
					</div>
					{action('eye', 'Put on the card', () => s.selectMember(member.uid))}
					{!draftMode && action('box', 'Move to Box', () => s.storeInBox(member.uid))}
					{action('trash', 'Remove from team', () => s.removeMember(member.uid), true)}
				</div>
			)}
		</Sheet>
	);
}

function BoxGrid() {
	const boxes = useStore((s) => s.library.boxes);
	const index = useStore((s) => Math.min(s.boxIndex, s.library.boxes.length - 1));
	const setIndex = useStore((s) => s.setBoxIndex);
	const takeFromBox = useStore((s) => s.takeFromBox);
	return (
		<div className='flex flex-col gap-3 px-4'>
			<div className='scrollbar-none flex gap-4 overflow-x-auto'>
				{boxes.map((b, i) => (
					<Tab key={b.id} selected={i === index} onClick={() => setIndex(i)}>{b.name}</Tab>
				))}
			</div>
			{/* The same cells as the desktop drawer: long-press drags to and from the party row above. */}
			<div className='grid grid-cols-6 justify-items-center gap-1'>
				{boxes[index].slots.map((set, i) => (
					<BoxCell key={i} box={index} slot={i} set={set} selected={false} onSelect={() => takeFromBox(index, i)} />
				))}
			</div>
			<p className='text-xs text-muted'>Tap a Pokémon to move it between the Box and the party. Long-press to drag; drop on a member to swap.</p>
		</div>
	);
}

/** Before the first add: the top four suggestions under the empty state, then a way into Browse. */
function StarterSuggestions({ onSeeAll }: { onSeeAll: () => void }) {
	const draftMode = useStore((s) => s.draftMode);
	if (draftMode) return <DraftStarters onSeeAll={onSeeAll} />;
	return <StockStarters onSeeAll={onSeeAll} />;
}

/** Draft Mode's starters: the first four picks that can go on the team now, roster picks first, then the board. */
function DraftStarters({ onSeeAll }: { onSeeAll: () => void }) {
	const { list } = useBoard();
	const onRoster = list.filter((item) => !item.state.ok && item.state.reason === 'drafted');
	const open = list.filter((item) => item.state.ok);
	const picks = [...onRoster, ...open].slice(0, 4);
	return (
		<div className='flex flex-col gap-3 pt-2'>
			<div className='grid grid-cols-2 gap-3'>
				{picks.map((item) => (
					<BoardCard key={item.species} item={item} wide />
				))}
			</div>
			<button type='button' onClick={onSeeAll} className='self-start text-base font-medium text-accent'>
				See all on the board
			</button>
		</div>
	);
}

function StockStarters({ onSeeAll }: { onSeeAll: () => void }) {
	const { team, list, roles } = useCandidates();
	return (
		<div className='flex flex-col gap-3 pt-2'>
			<div className='grid grid-cols-2 gap-3'>
				{list.slice(0, 4).map((s) => (
					<CandidateCard key={s.name} species={s.name} types={s.types} roles={roles[s.name]} casual={team.mode === 'casual'} wide />
				))}
			</div>
			<button type='button' onClick={onSeeAll} className='self-start text-base font-medium text-accent'>
				See all suggestions
			</button>
		</div>
	);
}

function Browse({ onParty, onChanges }: { onParty: () => void; onChanges: () => void }) {
	if (useStore((s) => s.draftMode)) return <DraftBrowse onParty={onParty} onChanges={onChanges} />;
	return <StockBrowse onParty={onParty} />;
}

/** Draft Mode's Browse: the party row, then the roster over the draft board. */
function DraftBrowse({ onParty, onChanges }: { onParty: () => void; onChanges: () => void }) {
	return (
		<div className='flex min-h-0 flex-1 flex-col gap-3 pt-2'>
			<PartyRow
				className='px-4'
				onTap={(m) => {
					useStore.getState().selectMember(m.uid);
					onParty();
				}}
			/>
			<MobileBoard onChanges={onChanges} />
		</div>
	);
}

function StockBrowse({ onParty }: { onParty: () => void }) {
	const { team, list, roles, loading, search: shownSearch } = useCandidates();
	const tab = useStore((s) => s.carouselTab);
	const role = useStore((s) => s.carouselRole);
	const support = useStore((s) => s.carouselSupport);
	const search = useStore((s) => s.carouselSearch);
	const setCarousel = useStore((s) => s.setCarousel);
	const [mode, setMode] = useState<'suggestions' | 'box'>('suggestions');
	return (
		<div className='flex min-h-0 flex-1 flex-col gap-3 pt-2'>
			<div className='flex gap-5 px-4'>
				<Tab selected={mode === 'suggestions'} onClick={() => setMode('suggestions')}>Suggestions</Tab>
				<Tab selected={mode === 'box'} onClick={() => setMode('box')}>Box</Tab>
			</div>
			{/* Left-aligned under the tabs and put across both, so drags to and from it stay short. */}
			<PartyRow
				className='border-t border-line px-4 pt-3'
				onTap={(m) => {
					const s = useStore.getState();
					if (mode === 'box') return s.storeInBox(m.uid);
					s.selectMember(m.uid);
					onParty();
				}}
			/>
			{mode === 'box' ? (
				<BoxGrid />
			) : (
				<>
					<div className='flex flex-col gap-2 px-4'>
						<SearchField placeholder={SEARCH_PLACEHOLDER} value={search} onChange={(e) => setCarousel({ carouselSearch: e.target.value })} onClear={() => setCarousel({ carouselSearch: '' })} />
						<div className='flex gap-2'>
							{team.mode === 'competitive' && <Select className='min-w-0 flex-1' label='Role' value={role} options={ROLE_OPTIONS} onChange={(v) => setCarousel({ carouselRole: v })} />}
							<Select className='min-w-0 flex-1' label='Support' value={support} options={SUPPORT_OPTIONS} onChange={(v) => setCarousel({ carouselSupport: v })} />
						</div>
						<div className='scrollbar-none flex gap-4 overflow-x-auto'>
							{tierTabs(team).map((t) => (
								<Tab key={t} selected={!search && tab === t} onClick={() => setCarousel({ carouselTab: t, carouselSearch: '' })}>{t}</Tab>
							))}
						</div>
					</div>
					<div className='grid min-h-0 flex-1 grid-cols-2 content-start gap-3 overflow-y-auto px-4 pb-4'>
						{list.slice(0, 80).map((s) => (
							<CandidateCard key={s.name} species={s.name} types={s.types} roles={roles[s.name]} casual={team.mode === 'casual'} wide />
						))}
						{!list.length && !loading && <p className='col-span-2 pt-2 text-base text-muted'>{emptyMessage(shownSearch, support, team.gen)}</p>}
					</div>
				</>
			)}
		</div>
	);
}

export function MobileApp() {
	const [tab, setTab] = useState<TabId>('party');
	const { theme, toggle } = useTheme();
	const team = useOpenTeam();
	const member = useSelectedMember();
	const openTeamId = useStore((s) => s.openTeamId);
	const inspector = useStore((s) => s.inspector);
	const slot = useStore((s) => s.activeMoveSlot);
	const [sheet, setSheet] = useState(false);
	// Draft sync opens only from its own button, never by itself.
	const [syncSheet, setSyncSheet] = useState(false);
	const draftMode = useStore((s) => s.draftMode);
	const chosen = useStore((s) => s.chosen);
	const setInspector = useStore((s) => s.setInspector);
	const firstTeam = useRef(openTeamId);
	const firstView = useRef(`${inspector}:${slot}`);
	const closeEditor = useCallback(() => setSheet(false), []);
	// Once the sheet has slid away, the editor goes back to the team view, so tapping the same row opens it again.
	// Doing it earlier would swap the editor's content to Team analysis while the sheet is still on screen.
	const resetEditor = useCallback(() => setInspector('team'), [setInspector]);
	// A choice in the editor (a move, ability, item, Tera type…) drags the sheet back down to the card.
	const lastChosen = useRef(chosen);
	useEffect(() => {
		if (chosen === lastChosen.current) return;
		lastChosen.current = chosen;
		closeEditor();
	}, [chosen, closeEditor]);

	// Opening a team from the Teams tab jumps to Party.
	useEffect(() => {
		if (openTeamId !== firstTeam.current) setTab('party');
		firstTeam.current = openTeamId;
	}, [openTeamId]);
	// Tapping a key row, move or stats opens the editor sheet. Selecting a member or opening a team also
	// changes the view, but those never open it: only a view change for the same member does.
	const memberUid = member?.uid ?? null;
	const firstMember = useRef(memberUid);
	useEffect(() => {
		const key = `${inspector}:${slot}`;
		const same = memberUid === firstMember.current;
		if (same && key !== firstView.current && memberUid && inspector !== 'team') setSheet(true);
		firstView.current = key;
		firstMember.current = memberUid;
	}, [inspector, slot, memberUid]);

	const tabs: [TabId, IconName, string][] = [['teams', 'teams', 'Teams'], ['party', 'party', 'Party'], ['browse', 'browse', 'Browse']];
	return (
		<div className='flex h-dvh flex-col overflow-hidden'>
			<header className='flex h-[52px] shrink-0 items-center gap-2 border-b border-line pl-4 pr-2'>
				<Logo size={32} />
				{/* Under 360 px the wordmark goes, so the sign-in button stays on screen with Draft Mode's toggle beside the others. */}
				<span className='font-head text-[20px] font-bold leading-6 max-[359px]:hidden'>Kingdra</span>
				<span className='flex-1' />
				<SpriteToggle />
				<DraftToggle tooltip='none' />
				<MotionToggle tooltip='none' />
				<IconButton icon={theme === 'dark' ? 'sun' : 'moon'} label={theme === 'dark' ? 'Light mode' : 'Dark mode'} onClick={toggle} tooltip='none' />
				<Account />
			</header>
			{tab === 'party' && (
				<button type='button' onClick={() => setTab('teams')} className='flex h-11 shrink-0 items-center gap-2 border-b border-line px-4 text-left'>
					<span className='size-1.5 rounded-full bg-accent' />
					<span className='text-base font-semibold'>{team.name}</span>
					<span className='text-xs text-muted'>{formatLabel(team)} - {team.members.length}/6</span>
					<span className='flex-1' />
					<Icon name='chevron-down' className='text-muted' />
				</button>
			)}
			<div className='flex min-h-0 flex-1 flex-col'>
				{tab === 'teams' && <div className='min-h-0 flex-1 overflow-y-auto'><TeamLibrary /></div>}
				{tab === 'party' && <Workspace empty={<StarterSuggestions onSeeAll={() => setTab('browse')} />} />}
				{tab === 'browse' && <Browse onParty={() => setTab('party')} onChanges={() => setSyncSheet(true)} />}
			</div>
			<nav className='flex h-[72px] shrink-0 border-t border-line'>
				{tabs.map(([id, icon, label]) => (
					<button key={id} type='button' onClick={() => setTab(id)} aria-current={tab === id} className='flex flex-1 flex-col items-center justify-center gap-1'>
						<Icon name={icon} className={tab === id ? 'text-accent' : 'text-muted'} />
						<span className={`text-xs ${tab === id ? 'font-medium' : 'text-muted'}`}>{label}</span>
					</button>
				))}
			</nav>
			<Sheet fixed open={sheet && !!member} onClose={closeEditor} onExited={resetEditor} label='Editor'>
				<Inspector />
			</Sheet>
			<Sheet open={syncSheet && draftMode} onClose={() => setSyncSheet(false)} label='Draft sync'>
				<div className='px-4 pb-8'>
					<DraftSyncView />
				</div>
			</Sheet>
			<MemberActions />
		</div>
	);
}

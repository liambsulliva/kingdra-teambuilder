'use client';

import { useRef, useState } from 'react';
import { Icon, type IconName } from '@/components/ui/Icon';
import { CodeBlock } from '@/components/ui/CodeBlock';
import { Keys } from '@/components/ui/Keys';
import { Button, NumberBox, Select } from '@/components/ui/controls';
import { Dialog, Field } from '@/components/shell/Dialogs';
import { costOf, defaultSettings, DRAFT_MODE_FORMATS, teamSpecies } from '@/lib/draft/draft';
import { fetchLeague, uploadLeague } from '@/lib/draft/client';
import { DRAFTEON_SCRIPT } from '@/lib/draft/drafteonScript';
import type { DraftSettings, Found, League, LeagueSource } from '@/lib/draft/types';
import { useStore } from '@/lib/store';

/** "A", "A and B", "A, B and C". */
export const listOf = (names: string[]) => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

const picks = (n: number) => `${n} ${n === 1 ? 'pick' : 'picks'}`;

/** Whether the format follows the Rules tab. */
function formatHint(league: League, format: string) {
	if (league.rules.format === format) return 'From the Rules tab.';
	return 'National Dex allows Pokémon, moves and items from past games.';
}

/** Where the sheet states a figure, and whether its places disagree. */
function sourceHint(found: Found[], value: number) {
	if (!found.length) return "The sheet doesn't say. Set it here.";
	const others = found.filter((f) => f.value !== value);
	const from = found.find((f) => f.value === value);
	const head = from ? `From ${from.where}.` : 'You changed this.';
	return others.length ? `${head} ${others.map((f) => `${f.where} says ${f.value}`).join('. ')}.` : head;
}

const SOURCES: Record<LeagueSource['kind'], { icon: IconName; title: string; note: string }> = {
	google: { icon: 'link', title: 'League sheet', note: 'Live Google Sheet. Kingdra keeps it current.' },
	file: { icon: 'upload', title: 'Uploaded league', note: "Uploaded file. It won't update." },
	drafteon: { icon: 'import', title: 'Drafteon league', note: 'Drafteon export, so import it again to see new picks.' },
};

function SourceLine({ league }: { league: League }) {
	const look = SOURCES[league.source.kind];
	return (
		<div className='flex items-center gap-2 rounded-md border border-line px-3 py-2'>
			<Icon name={look.icon} className='shrink-0 text-muted' />
			<div className='flex min-w-0 flex-1 flex-col'>
				<span className='truncate text-base font-semibold'>{league.title || look.title}</span>
				<span className='text-xs text-muted'>{look.note}</span>
			</div>
			{league.source.kind !== 'file' && (
				<a href={league.source.url} target='_blank' rel='noreferrer' className='inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline'>
					Open
					<Icon name='external' />
				</a>
			)}
		</div>
	);
}

function ErrorNote({ message }: { message: string }) {
	if (!message) return null;
	return (
		<p role='alert' className='flex items-start gap-1.5 text-xs text-danger'>
			<Icon name='warning' className='mt-px shrink-0' />
			{message}
		</p>
	);
}

/** Drafteon has no public API, so the viewer runs Kingdra's script on drafteon.com with their own session and pastes back what it copies. */
function DrafteonImport({ busy, disabled, error, onImport }: { busy: boolean; disabled: boolean; error: string; onImport: (text: string) => void }) {
	const [copyFailed, setCopyFailed] = useState(false);
	const [output, setOutput] = useState('');
	return (
		<>
			<ol className='flex list-decimal flex-col gap-5 pl-5 text-base'>
				<li className='space-y-2'>
					<p>Copy this script.</p>
					<CodeBlock code={DRAFTEON_SCRIPT} copyLabel='Copy script' onCopyFailed={() => setCopyFailed(true)} />
					{copyFailed && <p className='text-danger'>Kingdra couldn&apos;t copy the script, so select it and copy it by hand.</p>}
				</li>
				<li className='leading-6'>
					Sign in to drafteon.com and open your league&apos;s Draft Pool. Open the browser console with <Keys keys={['Ctrl', 'Shift', 'J']} />, or <Keys keys={['Cmd', 'Option', 'J']} /> on a Mac. Paste the script and press <Keys keys={['Enter']} />. The script copies the league to your clipboard.
				</li>
				<li className='space-y-2'>
					<p>Come back here and paste what it copied.</p>
					<textarea
						value={output}
						onChange={(e) => setOutput(e.target.value)}
						rows={3}
						spellCheck={false}
						aria-label='Script output'
						placeholder='{"kingdra":"drafteon", ...}'
						className='block w-full rounded-md border border-line bg-bg px-3 py-2 font-mono text-[11px] outline-none placeholder:text-muted focus:border-accent'
					/>
				</li>
			</ol>
			<ErrorNote message={error} />
			<div className='flex justify-end pt-1'>
				<Button variant='accent' icon='import' disabled={disabled || !output.trim()} onClick={() => onImport(output.trim())}>
					{busy ? 'Reading' : 'Import league'}
				</Button>
			</div>
		</>
	);
}

function SetupForm() {
	const current = useStore((s) => s.library.draft);
	const replacing = useStore((s) => s.draftMode);
	const setDialog = useStore((s) => s.setDialog);
	const confirmDraft = useStore((s) => s.confirmDraft);
	const [league, setLeague] = useState<League | null>(current?.league ?? null);
	const [settings, setSettings] = useState<DraftSettings | null>(current?.settings ?? null);
	const [link, setLink] = useState(current?.league.source.kind === 'google' ? current.league.source.url : '');
	const [busy, setBusy] = useState<'link' | 'file' | 'drafteon' | null>(null);
	const [error, setError] = useState('');
	const [drafteonOpen, setDrafteonOpen] = useState(false);
	const file = useRef<HTMLInputElement>(null);
	// on for an empty roster, and the user's call once they have picks of their own
	const [addPicks, setAddPicks] = useState(!current?.roster.length);
	const fresh = league !== current?.league;

	const load = async (kind: 'link' | 'file' | 'drafteon', run: () => Promise<League>) => {
		setBusy(kind);
		setError('');
		try {
			const next = await run();
			setLeague(next);
			setSettings(defaultSettings(next, current?.settings));
			setDrafteonOpen(false);
		} catch (e) {
			setError(e instanceof Error ? e.message : "Kingdra couldn't read this sheet.");
		} finally {
			setBusy(null);
		}
	};
	const showDrafteon = (isOpen: boolean) => {
		setError('');
		setDrafteonOpen(isOpen);
	};
	const patch = (p: Partial<DraftSettings>) => setSettings((s) => (s ? { ...s, ...p } : s));
	const coaches = league?.coaches ?? [];
	const newPicks = coaches.find((c) => c.name === settings?.coach)?.picks.filter((p) => !current?.roster.some((r) => r.species === p.species)).length ?? 0;

	return (
		<div className='flex flex-col gap-5'>
			<p role='note' className='flex items-start gap-1.5 rounded-md border border-line px-3 py-2 text-xs'>
				<Icon name='about' className='mt-px shrink-0 text-accent' />
				Draft Mode supports Pokémon Champions OU and Champions National Dex for now. Other formats are coming later.
			</p>
			<form
				className='flex flex-col gap-2'
				onSubmit={(e) => {
					e.preventDefault();
					if (link.trim()) void load('link', () => fetchLeague(link.trim()));
				}}
			>
				<span className='text-xs font-medium'>Google Sheets link</span>
				<div className='flex gap-2'>
					<input
						autoFocus={!league}
						value={link}
						onChange={(e) => setLink(e.target.value)}
						placeholder='https://docs.google.com/spreadsheets/d/...'
						aria-label='Google Sheets link'
						className='h-8 min-w-0 flex-1 rounded-md border border-line bg-bg px-3 text-base outline-none placeholder:text-muted focus:border-accent'
					/>
					<Button type='submit' variant={league ? 'secondary' : 'accent'} icon='link' disabled={!link.trim() || !!busy}>
						{busy === 'link' ? 'Reading' : 'Read sheet'}
					</Button>
				</div>
				<span className='text-xs text-muted'>
					Kingdra reads the Tiers, Drafts and Rules tabs and keeps them current. Share the sheet so anyone with the link can view it.
				</span>
			</form>
			<div className='flex flex-col gap-2'>
				<div className='flex flex-wrap items-center gap-2'>
					<input
						ref={file}
						type='file'
						accept='.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
						hidden
						onChange={(e) => {
							const f = e.target.files?.[0];
							e.target.value = '';
							if (f) void load('file', () => uploadLeague(f));
						}}
					/>
					<Button icon='upload' disabled={!!busy} onClick={() => file.current?.click()}>
						{busy === 'file' ? 'Reading' : 'Upload an .xlsx file'}
					</Button>
					<Button icon='import' disabled={!!busy} aria-haspopup='dialog' onClick={() => showDrafteon(true)}>
						Import from Drafteon
					</Button>
				</div>
				<Dialog open={drafteonOpen} onClose={() => setDialog(null)} onBack={() => showDrafteon(false)} title='Import from Drafteon' width={600}>
					<DrafteonImport busy={busy === 'drafteon'} disabled={!!busy} error={error} onImport={(text) => load('drafteon', () => uploadLeague(new File([text], 'drafteon.json', { type: 'application/json' })))} />
				</Dialog>
				<p className='flex items-start gap-1.5 text-xs text-muted'>
					<Icon name='warning' className='mt-px shrink-0' />
					An upload or Drafteon import is a snapshot, so Kingdra won&apos;t see later picks or rule changes until you import again. Use a Google Sheets link to stay current.
				</p>
			</div>
			<ErrorNote message={error} />
			{league && settings && (
				<>
					<div className='h-px bg-line' />
					<SourceLine league={league} />
					{replacing && fresh && (
						<p className='text-xs text-muted'>Your roster and teams stay. Kingdra prices your picks against this sheet and flags any that no longer fit.</p>
					)}
					<div className='grid grid-cols-1 gap-4 sm:grid-cols-2'>
						<Field label='Format' hint={formatHint(league, settings.format)}>
							<Select label='Format' value={settings.format} options={[...DRAFT_MODE_FORMATS]} onChange={(format) => patch({ format })} />
						</Field>
						<Field label='Coach' hint={settings.coach ? "Other coaches' picks become unavailable." : 'Every Pokémon stays available, whoever has drafted it.'}>
							<Select
								label='Coach'
								value={settings.coach ?? ''}
								options={[{ value: '', label: "I'm not a coach in this league" }, ...coaches.map((c) => ({ value: c.name, label: `${c.name} (${picks(c.picks.length)})` }))]}
								onChange={(v) => patch({ coach: v || null })}
							/>
							{newPicks > 0 && (
								<label className='flex cursor-pointer items-center gap-2 text-xs'>
									<input type='checkbox' checked={addPicks} onChange={(e) => setAddPicks(e.target.checked)} className='size-4 shrink-0 accent-accent' />
									Add {picks(newPicks)} to my roster
								</label>
							)}
						</Field>
					</div>
					<div className='grid grid-cols-1 gap-4 sm:grid-cols-2'>
						<Field label='Points' hint={sourceHint(league.budget.points, settings.points)}>
							<NumberBox label='Points' width='w-16' value={settings.points} min={1} max={9999} onCommit={(points) => patch({ points })} />
						</Field>
						<Field label='Picks' hint={sourceHint(league.budget.picks, settings.picks)}>
							<NumberBox label='Picks' width='w-16' value={settings.picks} min={1} max={99} onCommit={(picks) => patch({ picks })} />
						</Field>
					</div>
					<p className='text-xs text-muted'>
						{league.tiers.length} Pokémon on the board, {league.banned.length} banned, {coaches.length} {coaches.length === 1 ? 'coach' : 'coaches'}.
					</p>
					{league.unmatched.length > 0 && (
						<p className='flex items-start gap-1.5 text-xs text-danger'>
							<Icon name='warning' className='mt-px shrink-0' />
							Kingdra couldn&apos;t match {listOf(league.unmatched)}, so {league.unmatched.length === 1 ? 'it is' : 'they are'} off the board.
						</p>
					)}
					{(league.rules.enforced.length > 0 || league.rules.notEnforced.length > 0) && (
						<details className='text-xs'>
							<summary className='cursor-pointer font-medium'>
								Rules Kingdra checks ({league.rules.enforced.length + league.complexBans.length + league.banned.length})
							</summary>
							<ul className='mt-2 flex list-disc flex-col gap-1 pl-5 text-muted'>
								{league.rules.enforced.map((r) => <li key={r}>{r}</li>)}
								{league.banned.length > 0 && <li>{listOf(league.banned)} banned</li>}
								{league.complexBans.map((b) => <li key={`${b.species}+${b.with}`}>{b.species} can&apos;t use {b.with}</li>)}
							</ul>
							{league.rules.notEnforced.length > 0 && (
								<>
									<p className='mt-3 font-medium'>Rules Kingdra can&apos;t check</p>
									<ul className='mt-2 flex list-disc flex-col gap-1 pl-5 text-muted'>
										{league.rules.notEnforced.map((r) => <li key={r}>{r}</li>)}
									</ul>
								</>
							)}
						</details>
					)}
				</>
			)}
			<div className='flex flex-wrap items-center gap-2 pt-1'>
				<span className='flex-1' />
				<Button onClick={() => setDialog(null)}>Cancel</Button>
				<Button variant='accent' icon='draft' disabled={!league || !settings || !!busy} onClick={() => league && settings && confirmDraft(league, settings, addPicks && newPicks > 0)}>
					{current ? 'Save' : 'Start drafting'}
				</Button>
			</div>
		</div>
	);
}

export function DraftSetupDialog() {
	const open = useStore((s) => s.dialog === 'draftSetup');
	const setDialog = useStore((s) => s.setDialog);
	const existing = useStore((s) => !!s.library.draft);
	return (
		<Dialog open={open} onClose={() => setDialog(null)} title={existing ? 'League sheet' : 'Draft mode'} width={600}>
			<SetupForm />
		</Dialog>
	);
}

export function ReleasePickDialog() {
	const open = useStore((s) => s.dialog === 'releasePick');
	const entry = useStore((s) => s.library.draft?.roster.find((r) => r.uid === s.pendingRelease));
	const league = useStore((s) => s.library.draft?.league);
	const teams = useStore((s) => s.library.teams);
	const confirmRelease = useStore((s) => s.confirmRelease);
	const close = () => useStore.setState({ dialog: null, pendingRelease: null });
	const name = entry?.species ?? 'this Pokémon';
	const on = entry ? teams.filter((t) => t.members.some((m) => m.species === teamSpecies(entry.species))).map((t) => t.name) : [];
	const refund = entry && league ? costOf(league, entry) : 0;
	return (
		<Dialog
			open={open && !!entry}
			onClose={close}
			title={`Release ${name}?`}
			width={420}
		>
			<p className='text-base text-muted'>
				{name} is on {listOf(on)}. Releasing it gives back {refund} pts and takes it off {on.length === 1 ? 'that team' : 'those teams'}.
			</p>
			<div className='flex flex-wrap items-center gap-2 pt-1'>
				<span className='flex-1' />
				<Button onClick={close}>Cancel</Button>
				<button type='button' autoFocus onClick={confirmRelease} className='squishy inline-flex h-8 items-center gap-1.5 rounded-md bg-danger px-3 text-base font-medium text-white'>
					<Icon name='trash' />
					Release
				</button>
			</div>
		</Dialog>
	);
}

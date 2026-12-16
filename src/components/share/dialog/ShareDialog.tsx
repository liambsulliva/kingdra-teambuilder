'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog } from '@/components/shell/Dialogs';
import { Button } from '@/components/ui/controls';
import { Icon } from '@/components/ui/Icon';
import { useIsMobile } from '@/lib/hooks';
import { sharePath, teamHash } from '@/lib/share';
import {
	ShareError,
	createLink,
	isLive,
	stopLink,
	updateLink,
} from '@/lib/shareApi';
import { exportTeam } from '@/lib/showdown';
import { useOpenTeam, useStore } from '@/lib/store';
import SignInLink from './SignInLink';

const REASONS: Record<number, string> = {
	401: 'Your session has expired, sign in again',
	409: "You've reached the limit of 100 links",
	429: 'Too many requests, try again later',
};

const dayOf = (time: number, timeZone?: string) =>
	new Date(time).toLocaleDateString(undefined, {
		month: 'short',
		day: 'numeric',
		timeZone,
	});

const whenOf = (time: number) =>
	dayOf(time) === dayOf(Date.now())
		? new Date(time).toLocaleTimeString(undefined, {
				hour: 'numeric',
				minute: '2-digit',
			})
		: dayOf(time);

const PHONE_BUTTON = 'justify-center max-md:h-[40px] max-md:flex-1';
const TEXT_BUTTON =
	'inline-flex items-center gap-1.5 text-xs font-medium hover:underline max-md:min-h-[40px]';
const DANGER_BUTTON =
	'squishy inline-flex h-8 items-center rounded-md bg-danger px-3 text-base font-medium text-white disabled:opacity-40 max-md:h-[40px]';

export const ShareDialog = () => {
	const isOpen = useStore((s) => s.dialog === 'share');
	const setDialog = useStore((s) => s.setDialog);
	const toast = useStore((s) => s.toast);
	const isGuest = useStore((s) => s.shareOwner !== 'account');
	const putLink = useStore((s) => s.putShareLink);
	const dropLink = useStore((s) => s.dropShareLink);
	const team = useOpenTeam();
	const saved = useStore((s) => s.shareLinks[team.id]);
	const link = saved && isLive(saved) ? saved : null;
	const hasSystemShare = useIsMobile() && !!navigator.share;

	const [isStopping, setIsStopping] = useState(false);
	const [isBusy, setIsBusy] = useState(false);
	const [isUpdated, setIsUpdated] = useState(false);
	const [isCopied, setIsCopied] = useState(false);
	const [error, setError] = useState('');
	const session = useRef(0); // an answer that lands after the dialog closes must not show in the next one

	useEffect(() => {
		if (!isCopied) return;
		const timer = setTimeout(() => setIsCopied(false), 2000);
		return () => clearTimeout(timer);
	}, [isCopied]);

	const hash = useMemo(
		() => (isOpen && link ? teamHash(team) : ''),
		[isOpen, link, team]
	);
	const isStale = !!link && hash !== link.hash;
	const isEmpty = !team.members.length;

	const close = () => {
		session.current++;
		setDialog(null);
		setIsStopping(false);
		setIsBusy(false);
		setIsUpdated(false);
		setIsCopied(false);
		setError('');
	};

	const run = async (action: () => Promise<void>, fallback: string) => {
		const mine = session.current;
		const isCurrent = () => mine === session.current;
		setIsBusy(true);
		setError('');
		setIsCopied(false);
		try {
			await action();
		} catch (reason) {
			const status = reason instanceof ShareError ? reason.status : 0;
			if (isCurrent()) setError(REASONS[status] ?? fallback);
		}
		if (isCurrent()) setIsBusy(false);
	};

	const create = () =>
		run(
			async () => putLink(await createLink(team)),
			"Couldn't create the link"
		);

	const update = () =>
		link &&
		run(async () => {
			const mine = session.current;
			try {
				putLink(await updateLink(link.slug, team));
				if (mine === session.current) setIsUpdated(true);
			} catch (reason) {
				if (!(reason instanceof ShareError) || reason.status !== 404)
					throw reason;
				dropLink(team.id);
				if (mine === session.current)
					setError('This link was stopped on another device');
			}
		}, "Couldn't update the link");

	const stop = () =>
		link &&
		run(async () => {
			const mine = session.current;
			await stopLink(link.slug);
			dropLink(team.id);
			if (mine === session.current) close();
			toast('success', `Stopped sharing ${team.name}`);
		}, "Couldn't stop the link");

	const url = link ? window.location.origin + sharePath(link.slug) : '';

	const copyUrl = async () => {
		try {
			await navigator.clipboard.writeText(url);
			setError('');
			setIsCopied(true);
		} catch {
			setError("Couldn't copy to the clipboard");
		}
	};

	const copyText = async () => {
		try {
			await navigator.clipboard.writeText(exportTeam(team));
			close();
			toast('success', `${team.name} copied as Showdown text`);
		} catch {
			setError("Couldn't copy to the clipboard");
		}
	};

	const problem = error && (
		<p role='alert' className='flex items-center gap-1.5 text-xs text-danger'>
			<Icon name='warning' />
			{error}
		</p>
	);

	if (isOpen && isStopping)
		return (
			<Dialog
				open
				onClose={close}
				title={`Stop sharing ${team.name}?`}
				width={420}
				footer={
					<>
						<span className='flex-1' />
						<Button
							autoFocus
							onClick={() => setIsStopping(false)}
							className='max-md:h-[40px]'
						>
							Cancel
						</Button>
						<button
							type='button'
							onClick={stop}
							disabled={isBusy}
							className={DANGER_BUTTON}
						>
							{isBusy ? 'Stopping…' : 'Stop sharing'}
						</button>
					</>
				}
			>
				<p className='text-base text-muted'>The link will stop working.</p>
				{problem}
			</Dialog>
		);

	const showdown = !isEmpty && (
		<button type='button' onClick={copyText} className={TEXT_BUTTON}>
			<Icon name='export' />
			Copy Showdown text
		</button>
	);

	if (!link)
		return (
			<Dialog
				open={isOpen}
				onClose={close}
				title={`Share ${team.name}`}
				footer={
					<>
						{showdown}
						<span className='flex-1 max-md:hidden' />
						<Button
							data-autofocus
							variant='accent'
							icon='link'
							onClick={create}
							disabled={isBusy || isEmpty}
							className='justify-center max-md:order-first max-md:h-[40px] max-md:w-full'
						>
							{isBusy ? 'Creating…' : 'Create link'}
						</Button>
					</>
				}
			>
				{isGuest && (
					<div className='flex flex-col items-start gap-1.5'>
						<p className='text-base text-muted'>
							Guest links last 30 days and can&apos;t be changed or removed.
						</p>
						<SignInLink onOpen={close} />
					</div>
				)}
				{problem}
			</Dialog>
		);

	// the public page is cached once for every viewer, so it gives this day in UTC too
	const expiry =
		link.expiresAt !== undefined ? dayOf(link.expiresAt, 'UTC') : '';
	const status = () => {
		if (isStale)
			return isGuest
				? `Shows your old version until ${expiry}`
				: `Shows your version from ${whenOf(link.updatedAt)}`;
		if (isGuest && expiry) return `Expires ${expiry}`;
		return isUpdated ? 'Updated' : '';
	};

	const note = status();

	return (
		<Dialog
			open={isOpen}
			onClose={close}
			title={`Share ${team.name}`}
			footer={
				<>
					{isGuest ? (
						<SignInLink onOpen={close} />
					) : (
						<button
							type='button'
							onClick={() => {
								setError('');
								setIsStopping(true);
							}}
							disabled={isBusy}
							className={`${TEXT_BUTTON} text-danger`}
						>
							Stop sharing
						</button>
					)}
					<span className='flex-1' />
					{showdown}
				</>
			}
		>
			<div className='flex gap-2 max-md:flex-wrap'>
				<div className='flex h-8 min-w-0 flex-1 items-center rounded-md border border-line pl-3 max-md:h-[40px] max-md:flex-[1_0_100%]'>
					<span className='min-w-0 flex-1 select-all truncate text-base'>
						{url.replace(/^https?:\/\//, '')}
					</span>
					<a
						href={url}
						target='_blank'
						rel='noreferrer'
						aria-label='Open the shared page'
						className='inline-flex h-full w-8 shrink-0 items-center justify-center text-fg/80 hover:text-fg max-md:w-[40px]'
					>
						<Icon name='external' />
					</a>
				</div>
				<Button
					autoFocus
					data-autofocus
					variant={isStale && !isEmpty ? 'secondary' : 'accent'}
					icon={isCopied ? 'check' : 'duplicate'}
					onClick={copyUrl}
					className={`min-w-[104px] ${PHONE_BUTTON}`}
				>
					{isCopied ? 'Copied' : 'Copy link'}
				</Button>
				{hasSystemShare && (
					<Button
						icon='share'
						onClick={() =>
							navigator.share({ title: team.name, url }).catch(() => undefined)
						}
						className={PHONE_BUTTON}
					>
						Send link
					</Button>
				)}
			</div>
			<div className={note ? 'flex min-h-8 items-center gap-3' : 'sr-only'}>
				<p role='status' className='min-w-0 flex-1 text-xs text-muted'>
					{note}
				</p>
				{isStale && !isEmpty && (
					<Button
						variant='accent'
						onClick={isGuest ? create : update}
						disabled={isBusy}
						className='max-md:h-[40px]'
					>
						{isGuest
							? isBusy
								? 'Creating…'
								: 'Create new link'
							: isBusy
								? 'Updating…'
								: 'Update link'}
					</Button>
				)}
			</div>
			{problem}
		</Dialog>
	);
};

export const DeleteSharedDialog = () => {
	const isOpen = useStore((s) => s.dialog === 'deleteShared');
	const setDialog = useStore((s) => s.setDialog);
	const deleteTeam = useStore((s) => s.deleteTeam);
	const dropLink = useStore((s) => s.dropShareLink);
	const toast = useStore((s) => s.toast);
	const team = useOpenTeam();
	const slug = useStore((s) => s.shareLinks[team.id]?.slug);
	const [isBusy, setIsBusy] = useState(false);

	const remove = async () => {
		if (!slug) return;
		setIsBusy(true);
		try {
			await stopLink(slug);
			dropLink(team.id);
			deleteTeam(team.id);
		} catch {
			toast('error', `Couldn't stop the link, so ${team.name} wasn't deleted`);
		}
		setIsBusy(false);
		setDialog(null);
	};

	return (
		<Dialog
			open={isOpen}
			onClose={() => !isBusy && setDialog(null)}
			title={`Delete ${team.name}?`}
			width={420}
			footer={
				<>
					<span className='flex-1' />
					<Button
						data-autofocus
						onClick={() => setDialog(null)}
						disabled={isBusy}
						className='max-md:h-[40px]'
					>
						Cancel
					</Button>
					<button
						type='button'
						onClick={remove}
						disabled={isBusy}
						className={DANGER_BUTTON}
					>
						{isBusy ? 'Deleting…' : 'Delete'}
					</button>
				</>
			}
		>
			<p className='text-base text-muted'>Its link will stop working too.</p>
		</Dialog>
	);
};

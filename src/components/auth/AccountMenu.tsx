'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '@/components/ui/Icon';
import type { Account } from '@/lib/auth/types';

export const Avatar = ({
	account,
	size = 20,
}: {
	account: Account;
	size?: number;
}) =>
	account.imageUrl ? (
		// eslint-disable-next-line @next/next/no-img-element
		<img
			src={account.imageUrl}
			alt=''
			width={size}
			height={size}
			draggable={false}
			className='shrink-0 rounded-full object-cover'
			style={{ width: size, height: size }}
		/>
	) : (
		<span
			aria-hidden='true'
			className='inline-flex shrink-0 items-center justify-center rounded-full bg-accent-soft font-semibold leading-none text-accent'
			style={{ width: size, height: size, fontSize: Math.round(size * 0.55) }}
		>
			{account.email.charAt(0).toUpperCase()}
		</span>
	);

interface MenuItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
	icon: IconName;
	isFlipped?: boolean;
}

const MenuItem = ({ icon, isFlipped, children, ...rest }: MenuItemProps) => (
	<button
		type='button'
		role='menuitem'
		className='squishy flex h-8 w-full items-center gap-2 rounded-md px-2.5 text-left text-base font-medium text-fg hover:bg-hover focus-visible:bg-hover disabled:opacity-40'
		{...rest}
	>
		<Icon name={icon} className={isFlipped ? '-scale-x-100' : ''} />
		{children}
	</button>
);

export const MENU_PANEL =
	'w-60 origin-top-right animate-[menu-pop_260ms_cubic-bezier(0.22,1,0.36,1)] rounded-lg border border-line bg-bg p-1 text-fg shadow-[0_16px_48px_rgba(0,0,0,0.12)]';

interface MenuPanelProps {
	account: Account;
	onManage: () => void;
	onSignOut: () => void;
}

export const MenuPanel = ({ account, onManage, onSignOut }: MenuPanelProps) => (
	<>
		<p className='truncate px-2.5 pb-1.5 pt-2 text-xs text-muted'>
			{account.email}
		</p>
		<div className='mx-1 my-1 h-px bg-line' />
		<MenuItem icon='account' onClick={onManage}>
			Manage account
		</MenuItem>
		<MenuItem
			icon='sign-in'
			isFlipped
			disabled={account.busy === 'signOut'}
			onClick={onSignOut}
		>
			{account.busy === 'signOut' ? 'Signing out' : 'Sign out'}
		</MenuItem>
	</>
);

interface AccountMenuProps {
	account: Account;
	onManage: () => void;
}

export const AccountMenu = ({ account, onManage }: AccountMenuProps) => {
	const button = useRef<HTMLButtonElement>(null);
	const panel = useRef<HTMLDivElement>(null);
	const [anchor, setAnchor] = useState<DOMRect | null>(null);
	const isOpen = anchor !== null;
	const byKeyboard = useRef(false);
	const close = (isRefocusing = true) => {
		setAnchor(null);
		if (isRefocusing) button.current?.focus();
	};

	useEffect(() => {
		if (!isOpen) return;
		// a keyboard open starts on the first item, and a click only moves focus into the menu so no ring is drawn
		(byKeyboard.current ? panel.current?.querySelector<HTMLElement>('[role="menuitem"]') : panel.current)?.focus();
		const dismiss = (e: Event) => {
			const target = e.target as Node;
			if (!panel.current?.contains(target) && !button.current?.contains(target))
				setAnchor(null);
		};
		// a fixed panel would drift from its button, so moving the page closes it
		const drop = () => setAnchor(null);
		document.addEventListener('pointerdown', dismiss);
		window.addEventListener('resize', drop);
		window.addEventListener('scroll', drop, true);
		return () => {
			document.removeEventListener('pointerdown', dismiss);
			window.removeEventListener('resize', drop);
			window.removeEventListener('scroll', drop, true);
		};
	}, [isOpen]);

	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (e.key === 'Escape' || e.key === 'Tab') return close(e.key === 'Escape');
		if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
		e.preventDefault();
		const items = [
			...(panel.current?.querySelectorAll<HTMLElement>(
				'[role="menuitem"]:not(:disabled)'
			) ?? []),
		];
		const at = items.indexOf(document.activeElement as HTMLElement);
		items[
			(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
		]?.focus();
	};

	return (
		<>
			<button
				ref={button}
				type='button'
				aria-label='Account'
				aria-haspopup='menu'
				aria-expanded={isOpen}
				onClick={(e) => {
					byKeyboard.current = e.detail === 0;
					setAnchor(isOpen ? null : e.currentTarget.getBoundingClientRect());
				}}
				className={`squishy inline-flex size-8 items-center justify-center rounded-lg transition-colors hover:bg-hover ${isOpen ? 'bg-hover' : ''}`}
			>
				<Avatar account={account} />
			</button>
			{anchor &&
				createPortal(
					<div
						ref={panel}
						role='menu'
						aria-label='Account'
						tabIndex={-1}
						onKeyDown={handleKeyDown}
						style={{
							top: anchor.bottom + 6,
							right: Math.max(8, window.innerWidth - anchor.right),
						}}
						className={`fixed z-[110] outline-none ${MENU_PANEL}`}
					>
						<MenuPanel
							account={account}
							onManage={() => {
								close(false);
								onManage();
							}}
							onSignOut={() => void account.signOut()}
						/>
					</div>,
					document.body
				)}
		</>
	);
};

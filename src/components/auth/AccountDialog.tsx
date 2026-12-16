'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/controls';
import { Icon } from '@/components/ui/Icon';
import { ViewSwap } from '@/components/ui/motion-ui';
import { Dialog } from '@/components/shell/Dialogs';
import { useStore } from '@/lib/store';
import { errorMarks, type Account, type AuthProvider } from '@/lib/auth/types';
import { CODE_WIDTH } from './AuthDialog';
import { Avatar } from './AccountMenu';
import { CodeStep } from './CodeStep';
import { FormError, PasswordField, TextLink } from './fields';
import { LockGlyph, PROVIDERS } from './glyphs';

const ACCOUNT_WIDTH = 460;

type AccountView = 'main' | 'password' | 'delete' | 'verify' | 'verifyCode';

const TITLES = (account: Account): Record<AccountView, string> => ({
	main: 'Account',
	password: account.hasPassword ? 'Change password' : 'Set a password',
	delete: 'Delete your account?',
	verify: "Confirm it's you",
	verifyCode: "Confirm it's you",
});

const AccountTitle = ({
	account,
	view,
}: {
	account: Account;
	view: AccountView;
}) => (
	<span
		key={TITLES(account)[view]}
		className='inline-block animate-[rise_200ms_cubic-bezier(0.22,1,0.36,1)]'
	>
		{TITLES(account)[view]}
	</span>
);

interface MethodRowProps {
	glyph: React.ReactNode;
	name: string;
	status: string;
	children: React.ReactNode;
}

const MethodRow = ({ glyph, name, status, children }: MethodRowProps) => (
	<li className='flex items-center gap-3 px-3 py-2'>
		{glyph}
		<div className='flex min-w-0 flex-1 flex-col'>
			<span className='text-base font-medium'>{name}</span>
			<span className='truncate text-xs text-muted'>{status}</span>
		</div>
		{children}
	</li>
);

interface AccountBodyProps {
	account: Account;
	view: AccountView;
	onView: (view: AccountView) => void;
	onClose: () => void;
}

const AccountBody = ({
	account,
	view,
	onView,
	onClose,
}: AccountBodyProps) => {
	const toast = useStore((s) => s.toast);
	const [current, setCurrent] = useState('');
	const [next, setNext] = useState('');
	const [secret, setSecret] = useState('');
	const [lastFailures, setLastFailures] = useState(account.failures);
	const [lastVerifying, setLastVerifying] = useState(account.verifying);
	// a refused code empties the boxes, and a check that is over leaves nothing typed behind
	if (
		lastFailures !== account.failures ||
		lastVerifying !== account.verifying
	) {
		setLastFailures(account.failures);
		setLastVerifying(account.verifying);
		if (account.verifying !== 'password' || lastVerifying !== 'password')
			setSecret('');
	}
	const isBusy = account.busy !== null;
	const hasError = !!account.error;
	const marks = errorMarks(account.error);
	const methods =
		Number(account.hasPassword) + Object.keys(account.connections).length;
	const typing =
		(set: (value: string) => void) =>
		(e: React.ChangeEvent<HTMLInputElement>) => {
			if (hasError) account.clearError();
			set(e.target.value);
		};
	const show = (to: AccountView) => {
		account.clearError();
		setCurrent('');
		setNext('');
		onView(to);
	};

	return (
		<ViewSwap id={view} dir={view === 'main' ? -1 : 1}>
			{view === 'verify' && (
				<form
					noValidate
					className='flex flex-col gap-5'
					onSubmit={(e) => {
						e.preventDefault();
						if (!isBusy) void account.verify(secret);
					}}
				>
					<PasswordField
						label='Current password'
						autoComplete='current-password'
						autoFocus
						value={secret}
						onChange={typing(setSecret)}
						isInvalid={marks.current}
					/>
					<FormError message={account.error} />
					<div className='flex flex-wrap items-center gap-2 pt-1'>
						<TextLink
							disabled={isBusy}
							onClick={() => void account.verifyByCode()}
						>
							{account.busy === 'resend' ? 'Sending' : 'Email a code instead'}
						</TextLink>
						<span className='flex-1' />
						<Button
							type='submit'
							variant='accent'
							icon='check'
							disabled={isBusy || !secret}
						>
							{account.busy === 'verify' ? 'Checking' : 'Confirm'}
						</Button>
					</div>
				</form>
			)}
			{view === 'verifyCode' && (
				<form
					noValidate
					className='flex flex-col gap-5'
					onSubmit={(e) => {
						e.preventDefault();
						if (!isBusy) void account.verify(secret);
					}}
				>
					<CodeStep
						intro='Enter the code sent to'
						email={account.email}
						code={secret}
						onCode={(code) => {
							if (hasError) account.clearError();
							setSecret(code);
						}}
						onComplete={(code) => void account.verify(code)}
						onResend={() => void account.verifyByCode()}
						error={account.error}
						failures={account.failures}
						resendIn={account.resendIn}
						busy={
							account.busy === 'verify'
								? 'submit'
								: account.busy === 'resend'
									? 'resend'
									: null
						}
					/>
				</form>
			)}
			{view === 'main' && (
				<div className='flex flex-col gap-5'>
					<div className='flex items-center gap-3'>
						<Avatar account={account} size={40} />
						<span className='min-w-0 truncate text-base font-semibold'>
							{account.email}
						</span>
					</div>
					<div className='flex flex-col gap-2'>
						<span className='text-xs font-medium'>Sign-in methods</span>
						<ul className='flex flex-col divide-y divide-line rounded-md border border-line'>
							<MethodRow
								glyph={<LockGlyph className='text-muted' />}
								name='Password'
								status={account.hasPassword ? 'Set' : 'Not set'}
							>
								<Button disabled={isBusy} onClick={() => show('password')}>
									{account.hasPassword ? 'Change' : 'Set password'}
								</Button>
							</MethodRow>
							{(Object.keys(PROVIDERS) as AuthProvider[]).map((provider) => {
								const { name, Glyph } = PROVIDERS[provider];
								const linked = account.connections[provider];
								const working = account.busy === provider;
								return (
									<MethodRow
										key={provider}
										glyph={<Glyph />}
										name={name}
										status={linked ?? 'Not connected'}
									>
										{linked ? (
											<Button
												disabled={isBusy || methods < 2}
												onClick={() => void account.disconnect(provider)}
											>
												{working ? 'Disconnecting' : 'Disconnect'}
											</Button>
										) : (
											<Button
												icon='link'
												disabled={isBusy}
												onClick={() => void account.connect(provider)}
											>
												{working ? 'Opening' : 'Connect'}
											</Button>
										)}
									</MethodRow>
								);
							})}
						</ul>
					</div>
					<FormError message={account.error} />
					<div className='flex flex-wrap items-center gap-2 pt-1'>
						{account.canDelete && (
							<TextLink
								disabled={isBusy}
								onClick={() => show('delete')}
								className='text-danger'
							>
								Delete account
							</TextLink>
						)}
						<span className='flex-1' />
						<Button variant='accent' onClick={onClose}>
							Done
						</Button>
					</div>
				</div>
			)}
			{view === 'password' && (
				<form
					noValidate
					className='flex flex-col gap-5'
					onSubmit={async (e) => {
						e.preventDefault();
						if (isBusy || !(await account.changePassword(current, next)))
							return;
						toast('success', 'Password saved');
						show('main');
					}}
				>
					{account.hasPassword && (
						<PasswordField
							label='Current password'
							autoComplete='current-password'
							autoFocus
							value={current}
							onChange={typing(setCurrent)}
							isInvalid={marks.current}
						/>
					)}
					<PasswordField
						label='New password'
						autoComplete='new-password'
						autoFocus={!account.hasPassword}
						hint='Use at least 8 characters.'
						value={next}
						onChange={typing(setNext)}
						isInvalid={marks.password}
					/>
					<FormError message={account.error} />
					<div className='flex flex-wrap items-center gap-2 pt-1'>
						<span className='flex-1' />
						<Button onClick={() => show('main')}>Cancel</Button>
						<Button
							type='submit'
							variant='accent'
							icon='check'
							disabled={isBusy || !next || (account.hasPassword && !current)}
						>
							{account.busy === 'password' ? 'Saving' : 'Save password'}
						</Button>
					</div>
				</form>
			)}
			{view === 'delete' && (
				<div className='flex flex-col gap-5'>
					<p className='text-base text-muted'>
						This deletes {account.email} and every team saved to it, and it
						can&apos;t be undone.
					</p>
					<FormError message={account.error} />
					<div className='flex flex-wrap items-center gap-2 pt-1'>
						<span className='flex-1' />
						<Button autoFocus onClick={() => show('main')}>
							Cancel
						</Button>
						<button
							type='button'
							disabled={isBusy}
							onClick={() => void account.deleteAccount()}
							className='squishy inline-flex h-8 items-center gap-1.5 rounded-md bg-danger px-3 text-base font-medium text-white disabled:opacity-40'
						>
							<Icon name='trash' />
							{account.busy === 'delete' ? 'Deleting' : 'Delete account'}
						</button>
					</div>
				</div>
			)}
		</ViewSwap>
	);
};

interface AccountDialogProps {
	open: boolean;
	onClose: () => void;
	account: Account;
}

export const AccountDialog = ({
	open,
	onClose,
	account,
}: AccountDialogProps) => {
	const [chosen, setView] = useState<AccountView>('main');
	// a check covers the view that asked for it, which comes back when the check ends
	const view = account.verifying
		? account.verifying === 'code'
			? 'verifyCode'
			: 'verify'
		: chosen;
	const close = () => {
		account.cancelVerify();
		account.clearError();
		setView('main');
		onClose();
	};
	const back = () => {
		if (account.verifying) {
			account.cancelVerify();
			return;
		}
		account.clearError();
		setView('main');
	};
	return (
		<Dialog
			open={open}
			onClose={close}
			onBack={view === 'main' ? undefined : back}
			title={<AccountTitle account={account} view={view} />}
			width={view === 'verifyCode' ? CODE_WIDTH : ACCOUNT_WIDTH}
			shake={account.failures}
		>
			<AccountBody
				account={account}
				view={view}
				onView={setView}
				onClose={close}
			/>
		</Dialog>
	);
};

'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/controls';
import { Icon } from '@/components/ui/Icon';
import { Reveal, SwapText, ViewSwap } from '@/components/ui/motion-ui';
import { Dialog } from '@/components/shell/Dialogs';
import { errorMarks, type AuthFlow, type AuthProvider, type AuthView } from '@/lib/auth/types';
import { CODE_LENGTH, CodeBoxes, PasswordField, TextField } from './fields';
import { PROVIDERS } from './glyphs';

const AUTH_WIDTH = 420;
// 315 px leaves room for exactly six square code boxes and their gaps
const CODE_WIDTH = 315;

const isCodeView = (view: AuthView) =>
	view === 'verifyEmail' || view === 'deviceCode' || view === 'resetCode';
// sign in and create an account are one form that changes in place, so nothing they share moves between them
const isEntryView = (view: AuthView) => view === 'signIn' || view === 'signUp';

export const authWidth = (view: AuthView) =>
	isCodeView(view) ? CODE_WIDTH : AUTH_WIDTH;

const TITLES: Record<AuthView, string> = {
	signIn: 'Sign in',
	signUp: 'Create an account',
	verifyEmail: 'Check your email',
	deviceCode: 'Check your email',
	resetRequest: 'Reset your password',
	resetCode: 'Check your email',
	resetPassword: 'Set a new password',
};

// how far each view is from the first one, so a step forward slides in from the right and a step back from the left
const DEPTH: Record<AuthView, number> = {
	signIn: 0,
	signUp: 1,
	resetRequest: 1,
	verifyEmail: 2,
	deviceCode: 2,
	resetCode: 2,
	resetPassword: 3,
};

const BACK: Partial<Record<AuthView, 'signIn' | 'signUp' | 'resetRequest'>> = {
	verifyEmail: 'signUp',
	deviceCode: 'signIn',
	resetRequest: 'signIn',
	resetCode: 'resetRequest',
	resetPassword: 'signIn',
};

const RISE = 'animate-[rise_200ms_cubic-bezier(0.22,1,0.36,1)]';

export const AuthTitle = ({ view }: { view: AuthView }) => (
	<span key={view} className={`inline-block ${RISE}`}>
		{TITLES[view]}
	</span>
);

export const authBack = (flow: AuthFlow) => {
	const to = BACK[flow.view];
	return to ? () => flow.go(to) : undefined;
};

export const FormError = ({ message }: { message: string }) => {
	if (!message) return null;
	return (
		<p
			role='alert'
			className={`flex items-start gap-1.5 text-xs text-danger ${RISE}`}
		>
			<Icon name='warning' className='mt-px shrink-0' />
			{message}
		</p>
	);
};

export const TextLink = ({
	className = '',
	...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
	<button
		type='button'
		className={`squishy rounded text-xs font-medium hover:underline disabled:text-muted disabled:no-underline ${className}`}
		{...rest}
	/>
);

const Providers = ({ flow }: { flow: AuthFlow }) => (
	<div className='flex gap-2'>
		{(Object.keys(PROVIDERS) as AuthProvider[]).map((provider) => {
			const { name, Glyph } = PROVIDERS[provider];
			return (
				<Button
					key={provider}
					aria-label={`Continue with ${name}`}
					disabled={flow.busy !== null}
					onClick={() => void flow.withProvider(provider)}
					className='flex-1 justify-center'
				>
					<Glyph />
					{flow.busy === provider ? 'Opening' : name}
				</Button>
			);
		})}
	</div>
);

const Or = () => (
	<div className='flex items-center gap-3 text-xs text-muted'>
		<span className='h-px flex-1 bg-line' />
		or
		<span className='h-px flex-1 bg-line' />
	</div>
);

interface AuthBodyProps {
	flow: AuthFlow;
	seed?: { email?: string; password?: string; code?: string }; // what the fields start with, for the mockup's still frames
}

export const AuthBody = ({ flow, seed }: AuthBodyProps) => {
	const [email, setEmail] = useState(seed?.email ?? '');
	const [password, setPassword] = useState(seed?.password ?? '');
	const [code, setCode] = useState(seed?.code ?? '');
	const [view, setView] = useState(flow.view);
	const [dir, setDir] = useState<1 | -1>(1);
	const [failures, setFailures] = useState(flow.failures);
	if (view !== flow.view) {
		setDir(DEPTH[flow.view] >= DEPTH[view] ? 1 : -1);
		setView(flow.view);
		if (!isEntryView(view) || !isEntryView(flow.view)) setPassword('');
		setCode('');
	}
	// a refused code empties the boxes, and the new key puts the cursor back in the first one
	if (failures !== flow.failures) {
		setFailures(flow.failures);
		setCode('');
	}

	const isBusy = flow.busy !== null;
	const hasError = !!flow.error;
	const marks = errorMarks(flow.error);
	const typing =
		(set: (value: string) => void) =>
		(e: React.ChangeEvent<HTMLInputElement>) => {
			if (hasError) flow.clearError();
			set(e.target.value);
		};
	const label = (idle: string, busy: string) =>
		flow.busy === 'submit' ? busy : idle;

	const actions: Record<AuthView, () => Promise<void>> = {
		signIn: () => flow.signIn(email.trim(), password),
		signUp: () => flow.signUp(email.trim(), password),
		verifyEmail: () => flow.submitCode(code),
		deviceCode: () => flow.submitCode(code),
		resetRequest: () => flow.requestReset(email.trim()),
		resetCode: () => flow.submitCode(code),
		resetPassword: () => flow.setPassword(password),
	};

	const emailField = (autoComplete: string) => (
		<TextField
			label='Email'
			type='email'
			inputMode='email'
			autoComplete={autoComplete}
			autoCapitalize='none'
			spellCheck={false}
			autoFocus={!seed}
			placeholder='you@example.com'
			value={email}
			onChange={typing(setEmail)}
			isInvalid={marks.email}
		/>
	);

	return (
		<ViewSwap id={isEntryView(view) ? 'entry' : view} dir={dir}>
			<form
				noValidate
				className='flex flex-col gap-5'
				onSubmit={(e) => {
					e.preventDefault();
					if (!isBusy) void actions[view]();
				}}
			>
				{isEntryView(view) && (
					<>
						<Providers flow={flow} />
						<Or />
						{emailField(view === 'signIn' ? 'username' : 'email')}
						<PasswordField
							label='Password'
							autoComplete={
								view === 'signIn' ? 'current-password' : 'new-password'
							}
							hint={
								view === 'signUp' ? 'Use at least 8 characters.' : undefined
							}
							aside={
								<Reveal show={view === 'signIn'} className='flex'>
									<TextLink
										onClick={() => flow.go('resetRequest')}
										className='text-muted hover:text-fg'
									>
										Forgot password?
									</TextLink>
								</Reveal>
							}
							value={password}
							onChange={typing(setPassword)}
							isInvalid={marks.password}
						/>
						<FormError message={flow.error} />
						<div className='flex flex-wrap items-center gap-2 pt-1'>
							<TextLink
								onClick={(e) => {
									flow.go(view === 'signIn' ? 'signUp' : 'signIn');
									// the link becomes its opposite under the cursor, so typing carries on from the email
									e.currentTarget.form?.querySelector('input')?.focus();
								}}
							>
								<SwapText>
									{view === 'signIn' ? 'Create an account' : 'Sign in instead'}
								</SwapText>
							</TextLink>
							<span className='flex-1' />
							<Button
								type='submit'
								variant='accent'
								icon='sign-in'
								disabled={isBusy || !email.trim() || !password}
							>
								<SwapText>
									{view === 'signIn'
										? label('Sign in', 'Signing in')
										: label('Create account', 'Creating')}
								</SwapText>
							</Button>
						</div>
					</>
				)}
				{isCodeView(view) && (
					<>
						<p className='text-base text-muted'>
							Enter the code sent to
							<span className='block truncate text-fg'>{flow.email}</span>
						</p>
						<CodeBoxes
							key={flow.failures}
							autoFocus={!seed}
							value={code}
							onChange={(next) => {
								if (hasError) flow.clearError();
								setCode(next);
							}}
							onComplete={(full) => void flow.submitCode(full)}
							isInvalid={hasError}
							disabled={flow.busy === 'submit'}
						/>
						<FormError message={flow.error} />
						<div className='flex flex-wrap items-center gap-2 pt-1'>
							<TextLink
								disabled={isBusy || flow.resendIn > 0}
								onClick={() => void flow.resendCode()}
								className='tabular-nums'
							>
								{flow.busy === 'resend'
									? 'Sending'
									: flow.resendIn > 0
										? `Send a new code in ${flow.resendIn}s`
										: 'Send a new code'}
							</TextLink>
							<span className='flex-1' />
							<Button
								type='submit'
								variant='accent'
								icon='check'
								disabled={isBusy || code.length < CODE_LENGTH}
							>
								{label('Verify', 'Checking')}
							</Button>
						</div>
					</>
				)}
				{view === 'resetRequest' && (
					<>
						{emailField('username')}
						<FormError message={flow.error} />
						<div className='flex flex-wrap items-center gap-2 pt-1'>
							<span className='flex-1' />
							<Button
								type='submit'
								variant='accent'
								disabled={isBusy || !email.trim()}
							>
								{label('Send code', 'Sending')}
							</Button>
						</div>
					</>
				)}
				{view === 'resetPassword' && (
					<>
						<PasswordField
							label='New password'
							autoComplete='new-password'
							autoFocus={!seed}
							hint='Use at least 8 characters.'
							value={password}
							onChange={typing(setPassword)}
							isInvalid={marks.password}
						/>
						<FormError message={flow.error} />
						<div className='flex flex-wrap items-center gap-2 pt-1'>
							<span className='flex-1' />
							<Button
								type='submit'
								variant='accent'
								icon='check'
								disabled={isBusy || !password}
							>
								{label('Set password', 'Saving')}
							</Button>
						</div>
					</>
				)}
			</form>
		</ViewSwap>
	);
};

interface AuthDialogProps {
	open: boolean;
	onClose: () => void;
	flow: AuthFlow;
}

export const AuthDialog = ({ open, onClose, flow }: AuthDialogProps) => {
	const close = () => {
		flow.reset();
		onClose();
	};
	return (
		<Dialog
			open={open}
			onClose={close}
			onBack={authBack(flow)}
			title={<AuthTitle view={flow.view} />}
			width={authWidth(flow.view)}
			shake={flow.failures}
		>
			<AuthBody flow={flow} />
		</Dialog>
	);
};

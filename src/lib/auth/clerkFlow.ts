'use client';

import { useEffect, useRef, useState } from 'react';
import { useSignIn, useSignUp } from '@clerk/nextjs';
import { isClerkAPIResponseError } from '@clerk/nextjs/errors';
import {
	AUTH_ERRORS,
	type AuthBusy,
	type AuthProvider,
	type AuthView,
	type UseAuthFlow,
} from './types';

type SignIn = ReturnType<typeof useSignIn>['signIn'];
type SignUp = ReturnType<typeof useSignUp>['signUp'];

interface Step {
	view: AuthView;
	email?: string;
	hasSentCode?: boolean;
}

//* what an attempt leads to, where null means signed in and 'leaving' means the browser is on its way to the provider
type Outcome = Step | 'leaving' | null;

const RESEND_SECONDS = 30;

const MESSAGES: Record<string, string> = {
	form_identifier_not_found: AUTH_ERRORS.credentials,
	form_password_incorrect: AUTH_ERRORS.credentials,
	form_password_or_identifier_incorrect: AUTH_ERRORS.credentials,
	strategy_for_user_invalid: AUTH_ERRORS.credentials,
	factor_not_found: AUTH_ERRORS.credentials,
	form_identifier_exists: AUTH_ERRORS.emailTaken,
	email_address_exists: AUTH_ERRORS.emailTaken,
	form_password_length_too_short: AUTH_ERRORS.passwordShort,
	form_password_pwned: AUTH_ERRORS.passwordBreached,
	form_password_compromised: AUTH_ERRORS.passwordBreached,
	form_code_incorrect: AUTH_ERRORS.codeWrong,
	verification_expired: AUTH_ERRORS.codeExpired,
	// Clerk stops accepting a code after too many wrong guesses, and only a new one works
	verification_failed: AUTH_ERRORS.codeExpired,
	too_many_requests: AUTH_ERRORS.tooManyTries,
	signup_rate_limit_exceeded: AUTH_ERRORS.tooManyTries,
	network_error: AUTH_ERRORS.offline,
	clerk_offline: AUTH_ERRORS.offline,
};

const EMAIL_PARAMS = ['identifier', 'email_address'];

class FlowError extends Error {}

const messageFor = (error: unknown): string => {
	if (error instanceof FlowError) return error.message;
	if (isClerkAPIResponseError(error)) {
		const [first] = error.errors;
		if (error.status === 429) return AUTH_ERRORS.tooManyTries;
		if (!first || error.status >= 500) return AUTH_ERRORS.offline;
		if (MESSAGES[first.code]) return MESSAGES[first.code];
		const param = first.meta?.paramName ?? '';
		if (first.code.startsWith('form_param_') && EMAIL_PARAMS.includes(param))
			return AUTH_ERRORS.emailInvalid;
		return first.longMessage || first.message;
	}
	// a failed fetch reaches here as a plain Error with no code
	const { code, longMessage } = error as {
		code?: string;
		longMessage?: string;
	};
	return (code && MESSAGES[code]) || longMessage || AUTH_ERRORS.offline;
};

const providerMessageFor = (error: unknown): string => {
	const message = messageFor(error);
	return message === AUTH_ERRORS.offline || message === AUTH_ERRORS.tooManyTries
		? message
		: AUTH_ERRORS.provider;
};

const settle = async (call: Promise<{ error: unknown }>) => {
	const { error } = await call;
	if (error) throw error;
};

export const useClerkAuthFlow: UseAuthFlow = (onDone) => {
	const { signIn } = useSignIn();
	const { signUp } = useSignUp();
	const [view, setView] = useState<AuthView>('signIn');
	const [email, setEmail] = useState('');
	const [busy, setBusy] = useState<AuthBusy>(null);
	const [error, setError] = useState('');
	const [failures, setFailures] = useState(0);
	const [resendAt, setResendAt] = useState(0);
	const [resendIn, setResendIn] = useState(0);
	const running = useRef<symbol | null>(null);
	const onFreshSignIn = useRef<((fresh: SignIn) => void) | null>(null);

	// counts to a clock time, because a phone pauses timers while its owner is in the mail app
	useEffect(() => {
		if (!resendAt) return;
		const timer = setInterval(() => {
			const left = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
			setResendIn(left);
			if (!left) clearInterval(timer);
		}, 1000);
		return () => clearInterval(timer);
	}, [resendAt]);

	useEffect(() => {
		if (signIn.id) return;
		onFreshSignIn.current?.(signIn);
		onFreshSignIn.current = null;
	}, [signIn]);

	// the back button can restore this page from memory with the provider button still busy
	useEffect(() => {
		const release = (event: PageTransitionEvent) => {
			if (!event.persisted) return;
			running.current = null;
			setBusy(null);
		};
		window.addEventListener('pageshow', release);
		return () => window.removeEventListener('pageshow', release);
	}, []);

	const run = async (
		kind: Exclude<AuthBusy, null>,
		work: () => Promise<Outcome>,
		explain = messageFor
	) => {
		if (running.current) return;
		const mine = Symbol(kind);
		running.current = mine;
		setBusy(kind);
		setError('');
		try {
			// Clerk reports no error when the browser is offline, so nothing would look wrong
			if (!navigator.onLine) throw new FlowError(AUTH_ERRORS.offline);
			const outcome = await work();
			if (running.current !== mine || outcome === 'leaving') return;
			if (outcome) {
				setView(outcome.view);
				if (outcome.email !== undefined) setEmail(outcome.email);
				if (outcome.hasSentCode) {
					setResendAt(Date.now() + RESEND_SECONDS * 1000);
					setResendIn(RESEND_SECONDS);
				}
			}
		} catch (cause) {
			if (running.current !== mine) return;
			setError(explain(cause));
			setFailures((count) => count + 1);
		}
		running.current = null;
		setBusy(null);
	};

	const abandon = () => {
		running.current = null;
		setBusy(null);
		setError('');
		setResendAt(0);
		setResendIn(0);
	};

	const finish = async (attempt: SignIn | SignUp): Promise<null> => {
		await settle(attempt.finalize());
		onDone();
		return null;
	};

	const advanceSignIn = async (
		address: string,
		refusal: string = AUTH_ERRORS.provider
	): Promise<Outcome> => {
		switch (signIn.status) {
			case 'complete':
				return finish(signIn);
			case 'needs_new_password':
				return { view: 'resetPassword' };
			case 'needs_client_trust':
			case 'needs_second_factor':
				if (
					!signIn.supportedSecondFactors.some(
						({ strategy }) => strategy === 'email_code'
					)
				)
					throw new FlowError(AUTH_ERRORS.provider);
				await settle(signIn.mfa.sendEmailCode());
				return { view: 'deviceCode', email: address, hasSentCode: true };
			default:
				throw new FlowError(refusal);
		}
	};

	//! Clerk keeps the id of a failed sign-in, and sso() on one resolves without ever leaving the page
	const freshSignIn = async (): Promise<SignIn> => {
		if (!signIn.id) return signIn;
		return new Promise((resolve, reject) => {
			onFreshSignIn.current = resolve;
			signIn.reset().catch(reject);
		});
	};

	return {
		view,
		email,
		busy,
		error,
		failures,
		resendIn,
		clearError: () => setError(''),
		go: (next) => {
			abandon();
			setView(next);
		},
		reset: () => {
			abandon();
			setView('signIn');
			setEmail('');
			setFailures(0);
			if (signIn.id) void signIn.reset();
			if (signUp.id) void signUp.reset();
		},
		signIn: (address, password) =>
			run('submit', async () => {
				await settle(signIn.password({ emailAddress: address, password }));
				return advanceSignIn(address, AUTH_ERRORS.credentials);
			}),
		signUp: (address, password) =>
			run('submit', async () => {
				// create() always starts over, where password() would edit an older unfinished sign-up
				await settle(signUp.create({ emailAddress: address, password }));
				if (signUp.status === 'complete') return finish(signUp);
				await settle(signUp.verifications.sendEmailCode());
				return { view: 'verifyEmail', email: address, hasSentCode: true };
			}),
		withProvider: (provider: AuthProvider) =>
			run(
				provider,
				async () => {
					const fresh = await freshSignIn();
					await settle(
						fresh.sso({
							strategy: `oauth_${provider}`,
							redirectUrl: '/',
							redirectCallbackUrl: '/sso-callback',
						})
					);
					return 'leaving';
				},
				providerMessageFor
			),
		submitCode: (code) =>
			run('submit', async () => {
				if (view === 'verifyEmail') {
					await settle(signUp.verifications.verifyEmailCode({ code }));
					if (signUp.status === 'complete') return finish(signUp);
					throw new FlowError(AUTH_ERRORS.provider);
				}
				await settle(
					view === 'resetCode'
						? signIn.resetPasswordEmailCode.verifyCode({ code })
						: signIn.mfa.verifyEmailCode({ code })
				);
				return advanceSignIn(email);
			}),
		resendCode: async () => {
			if (resendIn > 0) return;
			await run('resend', async () => {
				if (view === 'verifyEmail')
					await settle(signUp.verifications.sendEmailCode());
				else if (view === 'resetCode')
					await settle(signIn.resetPasswordEmailCode.sendCode());
				else await settle(signIn.mfa.sendEmailCode());
				return { view, hasSentCode: true };
			});
		},
		requestReset: (address) =>
			run('submit', async () => {
				await settle(signIn.create({ identifier: address }));
				await settle(signIn.resetPasswordEmailCode.sendCode());
				return { view: 'resetCode', email: address, hasSentCode: true };
			}),
		setPassword: (password) =>
			run('submit', async () => {
				await settle(
					signIn.resetPasswordEmailCode.submitPassword({ password })
				);
				return advanceSignIn(email);
			}),
	};
};

'use client';

import { useEffect, useRef, useState } from 'react';
import { useClerk, useSession, useUser } from '@clerk/nextjs';
import { isClerkAPIResponseError } from '@clerk/nextjs/errors';
import { deleteCloudLibrary } from '@/lib/hooks';
import { useStore } from '@/lib/store';
import { useResendTimer } from './resendTimer';
import {
	AUTH_ERRORS,
	isLock,
	lockedFor,
	type Account,
	type AccountBusy,
	type AuthProvider,
	type UseAccount,
} from './types';

const PROVIDERS: AuthProvider[] = ['google', 'discord'];

// Clerk trusts a check for 10 minutes, so one that is almost up counts as expired
const FRESH_MINUTES = 9;

const NEEDS_CHECK = 'session_reverification_required';

const STALE_SIGN_IN =
	'That needs a recent sign-in, so sign out and back in, then try again.';

const DELETE_OFF = "Accounts can't be deleted here right now.";

const CODES: Record<string, string> = {
	form_password_incorrect: AUTH_ERRORS.currentPassword,
	form_password_validation_failed: AUTH_ERRORS.currentPassword,
	form_password_length_too_short: AUTH_ERRORS.passwordShort,
	form_password_pwned: AUTH_ERRORS.passwordBreached,
	form_password_compromised: AUTH_ERRORS.passwordBreached,
	identification_deletion_failed: AUTH_ERRORS.lastMethod,
	last_required_identification_deletion_failed: AUTH_ERRORS.lastMethod,
	form_code_incorrect: AUTH_ERRORS.codeWrong,
	verification_expired: AUTH_ERRORS.codeExpired,
	verification_failed: AUTH_ERRORS.codeExpired,
	[NEEDS_CHECK]: STALE_SIGN_IN,
	user_delete_self_not_enabled: DELETE_OFF,
	too_many_requests: AUTH_ERRORS.tooManyTries,
};

class FlowError extends Error {}
class Cancelled extends Error {}

const codeOf = (error: unknown) =>
	isClerkAPIResponseError(error) ? error.errors[0]?.code : undefined;

const isCompromised = (error: unknown) =>
	['form_password_compromised', 'form_password_pwned'].includes(
		codeOf(error) ?? ''
	);

const messageFor = (error: unknown, fallback?: string) => {
	if (error instanceof FlowError) return error.message;
	if (!isClerkAPIResponseError(error)) return AUTH_ERRORS.offline;
	if (error.status === 429) return AUTH_ERRORS.tooManyTries;
	const [first] = error.errors;
	if (isLock(first)) return lockedFor(first);
	return (
		CODES[first?.code ?? ''] ??
		fallback ??
		(first?.longMessage || first?.message || AUTH_ERRORS.offline)
	);
};

export const useClerkAccount: UseAccount = () => {
	const { user } = useUser();
	const { session } = useSession();
	const clerk = useClerk();
	const { signOut, setActive } = clerk;
	const toast = useStore((s) => s.toast);
	const [verifying, setVerifying] = useState<Account['verifying']>(null);
	const resend = useResendTimer();
	const check = useRef<{ pass: () => void; drop: () => void } | null>(null);
	const [busy, setBusy] = useState<AccountBusy>(null);
	const [error, setError] = useState('');
	const [failures, setFailures] = useState(0);

	//! the back button can restore the page with a connect() still marked busy
	useEffect(() => {
		const onShow = (event: PageTransitionEvent) => {
			if (event.persisted) setBusy(null);
		};
		window.addEventListener('pageshow', onShow);
		return () => window.removeEventListener('pageshow', onShow);
	}, []);

	if (!user || !session) return null;

	const fail = (message: string) => {
		setError(message);
		setFailures((count) => count + 1);
		setBusy(null);
		return false;
	};

	const run = async (
		kind: AccountBusy,
		action: () => Promise<unknown>,
		fallback?: string
	) => {
		setError('');
		//! while offline, Clerk's calls resolve as if they had worked
		if (!navigator.onLine) return fail(AUTH_ERRORS.offline);
		setBusy(kind);
		try {
			await action();
			return true;
		} catch (caught) {
			if (caught instanceof Cancelled) {
				setBusy(null);
				return false;
			}
			const message = messageFor(caught, fallback);
			//! the wrong password that locks an account also ends its sessions, which closes this dialog before it can say why
			if (
				isClerkAPIResponseError(caught) &&
				isLock(caught.errors[0]) &&
				!clerk.session
			)
				toast('error', message);
			return fail(message);
		}
	};

	const sendCode = async () => {
		const { supportedFirstFactors } = await session.startVerification({
			level: 'first_factor',
		});
		const factor = supportedFirstFactors?.find(
			({ strategy }) => strategy === 'email_code'
		);
		if (!factor || !('emailAddressId' in factor))
			throw new FlowError(STALE_SIGN_IN);
		await session.prepareFirstFactorVerification({
			strategy: 'email_code',
			emailAddressId: factor.emailAddressId,
		});
		resend.start();
		setVerifying('code');
	};

	//* resolves once the user has shown it's them, with the password they already typed when there is one
	const confirm = async (password?: string) => {
		if (password) {
			await session.startVerification({ level: 'first_factor' });
			try {
				await session.attemptFirstFactorVerification({
					strategy: 'password',
					password,
				});
				return;
			} catch (caught) {
				if (!isCompromised(caught)) throw caught;
			}
		}
		if (password || !user.passwordEnabled) await sendCode();
		else {
			await session.startVerification({ level: 'first_factor' });
			setVerifying('password');
		}
		setBusy(null);
		await new Promise<void>((resolve, reject) => {
			check.current = {
				pass: resolve,
				drop: () => reject(new Cancelled()),
			};
		});
	};

	//* runs an action again after a check, when Clerk refuses it without one
	const checked = async (
		kind: AccountBusy,
		action: () => Promise<unknown>,
		password?: string
	) => {
		try {
			return await action();
		} catch (caught) {
			if (codeOf(caught) !== NEEDS_CHECK) throw caught;
		}
		await confirm(password);
		setBusy(kind);
		return action();
	};

	const finish = async (kind: AccountBusy, action: () => Promise<unknown>) => {
		const isDone = await run(kind, action);
		setBusy(null);
		return isDone;
	};

	const linked = PROVIDERS.flatMap((provider) => {
		const account = user.verifiedExternalAccounts.find(
			(external) => external.provider === provider
		);
		return account ? [{ provider, account }] : [];
	});

	return {
		email: user.primaryEmailAddress?.emailAddress ?? '',
		imageUrl: user.hasImage ? user.imageUrl : null,
		hasPassword: user.passwordEnabled,
		canDelete: user.deleteSelfEnabled,
		connections: Object.fromEntries(
			linked.map(({ provider, account }) => [
				provider,
				account.emailAddress || account.accountIdentifier(),
			])
		),
		busy,
		error,
		failures,
		clearError: () => setError(''),
		signOut: async () => {
			// the empty callback replaces Clerk's redirect
			await finish('signOut', () => signOut(() => {}));
		},
		changePassword: (current, next) =>
			finish('password', () =>
				checked(
					'password',
					() =>
						user.updatePassword({
							newPassword: next,
							currentPassword: user.passwordEnabled ? current : undefined,
							signOutOfOtherSessions: true,
						}),
					user.passwordEnabled ? current : undefined
				)
			),
		connect: async (provider) => {
			await run(
				provider,
				async () => {
					let url: URL | null | undefined;
					await checked(provider, async () => {
						const { verification } = await user.createExternalAccount({
							strategy: `oauth_${provider}`,
							redirectUrl: `${window.location.origin}${window.location.pathname}`,
						});
						url = verification?.externalVerificationRedirectURL;
					});
					if (!url) throw new FlowError(AUTH_ERRORS.provider);
					window.location.assign(url.href);
				},
				AUTH_ERRORS.provider
			);
		},
		disconnect: async (provider) => {
			const link = linked.find((entry) => entry.provider === provider);
			if (!link) return;
			if (!user.passwordEnabled && linked.length === 1) {
				fail(AUTH_ERRORS.lastMethod);
				return;
			}
			await finish(provider, () =>
				checked(provider, () => link.account.destroy())
			);
		},
		deleteAccount: async () => {
			if (!user.deleteSelfEnabled) {
				fail(DELETE_OFF);
				return;
			}
			const remove = async () => {
				// the saved teams go first, because the route needs the session that deleting the user ends
				const restore = await deleteCloudLibrary();
				try {
					await user.delete();
				} catch (refused) {
					await restore();
					throw refused;
				}
				await setActive({ session: null });
			};
			await finish('delete', async () => {
				//! the age Clerk keeps in the browser doesn't grow on its own
				await session.reload();
				const [age] = session.factorVerificationAge ?? [0];
				// asks first when Clerk is sure to, so the saved teams aren't deleted only to be put back
				if (age < 0 || age >= FRESH_MINUTES) {
					try {
						await confirm();
					} catch (caught) {
						// Clerk may have these checks off, and then the delete needs none
						if (caught instanceof Cancelled) throw caught;
					}
					setBusy('delete');
				}
				await checked('delete', remove);
			});
		},
		verifying,
		resendIn: resend.resendIn,
		verify: async (secret) => {
			let isVerified = false;
			await finish('verify', async () => {
				try {
					await session.attemptFirstFactorVerification(
						verifying === 'code'
							? { strategy: 'email_code', code: secret }
							: { strategy: 'password', password: secret }
					);
					isVerified = true;
				} catch (caught) {
					if (!isCompromised(caught)) throw caught;
					await sendCode();
				}
			});
			if (!isVerified) return;
			setVerifying(null);
			check.current?.pass();
			check.current = null;
		},
		verifyByCode: async () => {
			if (resend.resendIn > 0 && verifying === 'code') return;
			await finish('resend', sendCode);
		},
		cancelVerify: () => {
			setVerifying(null);
			setError('');
			check.current?.drop();
			check.current = null;
		},
	};
};

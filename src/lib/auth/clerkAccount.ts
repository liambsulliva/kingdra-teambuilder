'use client';

import { useEffect, useState } from 'react';
import { useClerk, useUser } from '@clerk/nextjs';
import { isClerkAPIResponseError } from '@clerk/nextjs/errors';
import { deleteCloudLibrary } from '@/lib/hooks';
import {
	AUTH_ERRORS,
	type AccountBusy,
	type AuthProvider,
	type UseAccount,
} from './types';

const PROVIDERS: AuthProvider[] = ['google', 'discord'];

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
	session_reverification_required: STALE_SIGN_IN,
	user_delete_self_not_enabled: DELETE_OFF,
	too_many_requests: AUTH_ERRORS.tooManyTries,
};

const messageFor = (error: unknown, fallback?: string) => {
	if (!isClerkAPIResponseError(error)) return AUTH_ERRORS.offline;
	if (error.status === 429) return AUTH_ERRORS.tooManyTries;
	const [first] = error.errors;
	return (
		CODES[first?.code ?? ''] ??
		fallback ??
		(first?.longMessage || first?.message || AUTH_ERRORS.offline)
	);
};

export const useClerkAccount: UseAccount = () => {
	const { user } = useUser();
	const { signOut, setActive } = useClerk();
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

	if (!user) return null;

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
			return fail(messageFor(caught, fallback));
		}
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
				user.updatePassword({
					newPassword: next,
					currentPassword: user.passwordEnabled ? current : undefined,
					signOutOfOtherSessions: true,
				})
			),
		connect: async (provider) => {
			await run(
				provider,
				async () => {
					const { verification } = await user.createExternalAccount({
						strategy: `oauth_${provider}`,
						redirectUrl: `${window.location.origin}/`,
					});
					const url = verification?.externalVerificationRedirectURL;
					if (!url) return fail(AUTH_ERRORS.provider);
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
			await finish(provider, () => link.account.destroy());
		},
		deleteAccount: async () => {
			if (!user.deleteSelfEnabled) {
				fail(DELETE_OFF);
				return;
			}
			await finish('delete', async () => {
				// the saved teams go first, because the route needs the session that deleting the user ends
				const restore = await deleteCloudLibrary();
				try {
					await user.delete();
				} catch (refused) {
					await restore();
					throw refused;
				}
				await setActive({ session: null });
			});
		},
	};
};

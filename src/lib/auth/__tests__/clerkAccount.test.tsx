import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ClerkAPIResponseError } from '@clerk/nextjs/errors';
import { useClerkAccount } from '../clerkAccount';
import { useStore } from '@/lib/store';
import { AUTH_ERRORS, type Account } from '../types';

const clerk = vi.hoisted(() => ({
	user: undefined as Record<string, unknown> | null | undefined,
	signOut: vi.fn(),
	setActive: vi.fn(),
	session: null as unknown,
	live: null as unknown, // what useClerk().session reads, which goes null as soon as Clerk ends it
}));
vi.mock('@clerk/nextjs', () => ({
	useUser: () => ({ user: clerk.user }),
	useSession: () => ({ session: clerk.session }),
	useClerk: () => ({
		signOut: clerk.signOut,
		setActive: clerk.setActive,
		get session() {
			return clerk.live;
		},
	}),
}));

const session = {
	factorVerificationAge: [0, -1] as [number, number] | null,
	reload: vi.fn(),
	startVerification: vi.fn(),
	prepareFirstFactorVerification: vi.fn(),
	attemptFirstFactorVerification: vi.fn(),
};

const library = vi.hoisted(() => ({ remove: vi.fn(), restore: vi.fn() }));
vi.mock('@/lib/hooks', () => ({ deleteCloudLibrary: library.remove }));

const external = (
	provider: string,
	emailAddress = `${provider}@example.com`
) => ({
	provider,
	emailAddress,
	accountIdentifier: () => 'kingdra_fan',
	destroy: vi.fn(async () => {}),
});

const signIn = (overrides: Record<string, unknown> = {}) => {
	const user = {
		primaryEmailAddress: { emailAddress: 'me@example.com' },
		hasImage: false,
		imageUrl: 'https://img.clerk.com/default',
		passwordEnabled: true,
		deleteSelfEnabled: true,
		verifiedExternalAccounts: [] as ReturnType<typeof external>[],
		updatePassword: vi.fn(async () => {}),
		createExternalAccount: vi.fn(),
		delete: vi.fn(async () => {}),
		...overrides,
	};
	clerk.user = user;
	return user;
};

const STALE = 'session_reverification_required';

const apiError = (code: string, status = 422, longMessage = '') =>
	new ClerkAPIResponseError(code, {
		status,
		data: [{ code, message: code, long_message: longMessage }],
	});

let root: Root;
let account: Account | null;

const Probe = () => {
	const current = useClerkAccount();
	useLayoutEffect(() => {
		account = current;
	});
	return null;
};
const mount = () => act(() => root.render(<Probe />));
const run = <T,>(action: (current: Account) => Promise<T>) =>
	act(() => action(account!));

beforeEach(() => {
	(
		globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
	).IS_REACT_ACT_ENVIRONMENT = true;
	clerk.user = undefined;
	clerk.session = session;
	clerk.live = session;
	session.factorVerificationAge = [0, -1];
	session.reload.mockReset().mockResolvedValue(session);
	session.startVerification.mockReset().mockResolvedValue({
		supportedFirstFactors: [
			{ strategy: 'password' },
			{ strategy: 'email_code', emailAddressId: 'idn_1' },
		],
	});
	session.prepareFirstFactorVerification.mockReset().mockResolvedValue({});
	session.attemptFirstFactorVerification.mockReset().mockResolvedValue({});
	useStore.setState({ toasts: [] });
	clerk.signOut.mockReset().mockResolvedValue(undefined);
	clerk.setActive.mockReset().mockResolvedValue(undefined);
	library.restore.mockReset().mockResolvedValue(undefined);
	library.remove.mockReset().mockResolvedValue(library.restore);
	root = createRoot(document.createElement('div'));
});

afterEach(() => {
	act(() => root.unmount());
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('account details', () => {
	it.each([undefined, null])('is null when the user is %s', (user) => {
		clerk.user = user;
		mount();
		expect(account).toBeNull();
	});

	it('maps the user, leaving out the default picture', () => {
		signIn({
			verifiedExternalAccounts: [
				external('google'),
				external('discord', ''),
				external('github'),
			],
		});
		mount();
		expect(account).toMatchObject({
			email: 'me@example.com',
			imageUrl: null,
			hasPassword: true,
			canDelete: true,
			busy: null,
			error: '',
			failures: 0,
		});
		expect(account!.connections).toEqual({
			google: 'google@example.com',
			discord: 'kingdra_fan',
		});
	});

	it("passes on the user's own picture", () => {
		signIn({ hasImage: true, imageUrl: 'https://img.clerk.com/mine' });
		mount();
		expect(account!.imageUrl).toBe('https://img.clerk.com/mine');
	});
});

describe('signOut', () => {
	it('gives Clerk a callback, so it does not redirect', async () => {
		signIn();
		mount();
		await run((a) => a.signOut());
		expect(clerk.signOut).toHaveBeenCalledWith(expect.any(Function));
		expect(account!.busy).toBeNull();
	});
});

describe('changePassword', () => {
	it('sends both passwords and reports busy until it resolves', async () => {
		let resolve = () => {};
		const user = signIn({
			updatePassword: vi.fn(() => new Promise<void>((r) => (resolve = r))),
		});
		mount();
		let result: Promise<boolean>;
		act(() => {
			result = account!.changePassword('old-pass', 'new-pass');
		});
		expect(account!.busy).toBe('password');
		await act(async () => resolve());
		expect(await result!).toBe(true);
		expect(account!.busy).toBeNull();
		expect(user.updatePassword).toHaveBeenCalledWith({
			currentPassword: 'old-pass',
			newPassword: 'new-pass',
			signOutOfOtherSessions: true,
		});
	});

	it('sets a first password without a current one', async () => {
		const user = signIn({ passwordEnabled: false });
		mount();
		expect(await run((a) => a.changePassword('ignored', 'new-pass'))).toBe(
			true
		);
		expect(user.updatePassword).toHaveBeenCalledWith(
			expect.objectContaining({ currentPassword: undefined })
		);
	});

	it.each([
		['form_password_incorrect', 422, AUTH_ERRORS.currentPassword],
		['form_password_validation_failed', 422, AUTH_ERRORS.currentPassword],
		['form_password_length_too_short', 422, AUTH_ERRORS.passwordShort],
		['form_password_pwned', 422, AUTH_ERRORS.passwordBreached],
		['rate_limited', 429, AUTH_ERRORS.tooManyTries],
		['form_new_password_matches_current', 422, "Clerk's own message."],
	])('maps %s', async (code, status, message) => {
		signIn({
			updatePassword: vi
				.fn()
				.mockRejectedValue(apiError(code, status, "Clerk's own message.")),
		});
		mount();
		expect(await run((a) => a.changePassword('a', 'b'))).toBe(false);
		expect(account).toMatchObject({ busy: null, error: message, failures: 1 });
	});

	it('answers a check with the current password that was already typed', async () => {
		const updatePassword = vi
			.fn()
			.mockRejectedValueOnce(apiError(STALE, 403))
			.mockResolvedValue(undefined);
		signIn({ updatePassword });
		mount();
		expect(await run((a) => a.changePassword('old-pass', 'new-pass'))).toBe(
			true
		);
		expect(session.attemptFirstFactorVerification).toHaveBeenCalledWith({
			strategy: 'password',
			password: 'old-pass',
		});
		expect(updatePassword).toHaveBeenCalledTimes(2);
		expect(account).toMatchObject({ verifying: null, busy: null, failures: 0 });
	});

	it('marks the current password when that check refuses it', async () => {
		session.attemptFirstFactorVerification.mockRejectedValue(
			apiError('form_password_incorrect')
		);
		signIn({
			updatePassword: vi.fn().mockRejectedValue(apiError(STALE, 403)),
		});
		mount();
		expect(await run((a) => a.changePassword('wrong', 'new-pass'))).toBe(
			false
		);
		expect(account).toMatchObject({
			verifying: null,
			error: AUTH_ERRORS.currentPassword,
			failures: 1,
		});
	});

	it('emails a code before a first password is set', async () => {
		const updatePassword = vi
			.fn()
			.mockRejectedValueOnce(apiError(STALE, 403))
			.mockResolvedValue(undefined);
		signIn({ passwordEnabled: false, updatePassword });
		mount();
		let result: Promise<boolean>;
		await act(async () => {
			result = account!.changePassword('', 'new-pass');
		});
		expect(session.prepareFirstFactorVerification).toHaveBeenCalledWith({
			strategy: 'email_code',
			emailAddressId: 'idn_1',
		});
		expect(account).toMatchObject({
			verifying: 'code',
			busy: null,
			resendIn: 30,
		});
		await run((a) => a.verify('424242'));
		expect(await result!).toBe(true);
		expect(updatePassword).toHaveBeenCalledTimes(2);
		expect(account!.verifying).toBeNull();
	});

	it('toasts a lock that ended the session, because the dialog closes with it', async () => {
		signIn({
			updatePassword: vi.fn(async () => {
				clerk.live = null;
				// what Clerk answers the attempt that uses up the last try
				throw new ClerkAPIResponseError('locked', {
					status: 422,
					data: [
						{
							code: 'form_password_validation_failed',
							message: 'Incorrect password.',
							meta: { remaining_attempts: 0, lockout_expires_in_seconds: 3599 },
						},
					],
				});
			}),
		});
		mount();
		await run((a) => a.changePassword('a', 'b'));
		expect(useStore.getState().toasts.map((t) => t.message)).toEqual([
			'Too many wrong tries have locked this account for 60 minutes.',
		]);
	});

	it('counts a repeated failure and clears the message', async () => {
		signIn({
			updatePassword: vi.fn().mockRejectedValue(new Error('Network error')),
		});
		mount();
		await run((a) => a.changePassword('a', 'b'));
		await run((a) => a.changePassword('a', 'b'));
		expect(account).toMatchObject({ error: AUTH_ERRORS.offline, failures: 2 });
		act(() => account!.clearError());
		expect(account).toMatchObject({ error: '', failures: 2 });
	});
});

describe('connect', () => {
	it('leaves for the provider and comes back to the same page', async () => {
		const assign = vi.fn();
		vi.stubGlobal('location', {
			origin: 'https://kingdra.test',
			pathname: '/t/abcDEF1234',
			assign,
		});
		const user = signIn({
			createExternalAccount: vi.fn(async () => ({
				verification: {
					externalVerificationRedirectURL: new URL('https://discord.test/auth'),
				},
			})),
		});
		mount();
		await run((a) => a.connect('discord'));
		expect(user.createExternalAccount).toHaveBeenCalledWith({
			strategy: 'oauth_discord',
			redirectUrl: 'https://kingdra.test/t/abcDEF1234',
		});
		expect(assign).toHaveBeenCalledWith('https://discord.test/auth');
		expect(account!.busy).toBe('discord');

		act(() => {
			window.dispatchEvent(
				Object.assign(new Event('pageshow'), { persisted: true })
			);
		});
		expect(account!.busy).toBeNull();
	});

	it.each([
		['Clerk refuses', () => Promise.reject(apiError('oauth_config_missing'))],
		['there is no link to open', async () => ({ verification: null })],
	])('fails once when %s', async (_name, createExternalAccount) => {
		signIn({ createExternalAccount });
		mount();
		await run((a) => a.connect('google'));
		expect(account).toMatchObject({
			busy: null,
			error: AUTH_ERRORS.provider,
			failures: 1,
		});
	});
});

describe('disconnect', () => {
	it('removes the link when a password remains', async () => {
		const google = external('google');
		signIn({ verifiedExternalAccounts: [google] });
		mount();
		await run((a) => a.disconnect('google'));
		expect(google.destroy).toHaveBeenCalledOnce();
		expect(account).toMatchObject({ busy: null, failures: 0 });
	});

	it('removes one of two links without a password', async () => {
		const google = external('google');
		signIn({
			passwordEnabled: false,
			verifiedExternalAccounts: [google, external('discord')],
		});
		mount();
		await run((a) => a.disconnect('google'));
		expect(google.destroy).toHaveBeenCalledOnce();
	});

	it('refuses to remove the only way to sign in', async () => {
		const google = external('google');
		signIn({ passwordEnabled: false, verifiedExternalAccounts: [google] });
		mount();
		await run((a) => a.disconnect('google'));
		expect(google.destroy).not.toHaveBeenCalled();
		expect(account).toMatchObject({
			error: AUTH_ERRORS.lastMethod,
			failures: 1,
		});
	});
});

describe('deleteAccount', () => {
	it('deletes the saved teams, then the user, then ends the session', async () => {
		const order: string[] = [];
		library.remove.mockImplementation(async () => {
			order.push('library');
			return library.restore;
		});
		const user = signIn({ delete: vi.fn(async () => void order.push('user')) });
		mount();
		await run((a) => a.deleteAccount());
		expect(order).toEqual(['library', 'user']);
		expect(user.delete).toHaveBeenCalledOnce();
		expect(library.restore).not.toHaveBeenCalled();
		expect(clerk.setActive).toHaveBeenCalledWith({ session: null });
	});

	it('keeps the user when the saved teams cannot be deleted', async () => {
		library.remove.mockRejectedValue(new Error('Delete failed (500)'));
		const user = signIn();
		mount();
		await run((a) => a.deleteAccount());
		expect(user.delete).not.toHaveBeenCalled();
		expect(clerk.setActive).not.toHaveBeenCalled();
		expect(account).toMatchObject({
			busy: null,
			error: AUTH_ERRORS.offline,
			failures: 1,
		});
	});

	it('asks for the password before it touches the saved teams when the sign-in is old', async () => {
		// the browser's copy of the age is only right after a reload
		session.reload.mockImplementation(async () => {
			session.factorVerificationAge = [42, -1];
		});
		const user = signIn();
		mount();
		let result: Promise<void>;
		await act(async () => {
			result = account!.deleteAccount();
		});
		expect(account!.verifying).toBe('password');
		expect(library.remove).not.toHaveBeenCalled();

		session.attemptFirstFactorVerification.mockRejectedValueOnce(
			apiError('form_password_incorrect')
		);
		await run((a) => a.verify('wrong'));
		expect(account).toMatchObject({
			verifying: 'password',
			error: AUTH_ERRORS.currentPassword,
		});
		expect(library.remove).not.toHaveBeenCalled();

		await run((a) => a.verify('right'));
		await act(() => result);
		expect(user.delete).toHaveBeenCalledOnce();
		expect(clerk.setActive).toHaveBeenCalledWith({ session: null });
	});

	it('switches to an emailed code when the password is compromised', async () => {
		session.factorVerificationAge = [42, -1];
		session.attemptFirstFactorVerification.mockRejectedValueOnce(
			apiError('form_password_compromised')
		);
		signIn();
		mount();
		await act(async () => void account!.deleteAccount());
		await run((a) => a.verify('leaked'));
		expect(account).toMatchObject({ verifying: 'code', error: '' });
	});

	it('deletes nothing when the check is cancelled', async () => {
		session.factorVerificationAge = [42, -1];
		const user = signIn();
		mount();
		let result: Promise<void>;
		await act(async () => {
			result = account!.deleteAccount();
		});
		act(() => account!.cancelVerify());
		await act(() => result);
		expect(library.remove).not.toHaveBeenCalled();
		expect(user.delete).not.toHaveBeenCalled();
		expect(account).toMatchObject({
			verifying: null,
			busy: null,
			error: '',
			failures: 0,
		});
	});

	it('deletes without a check when the instance has none to give', async () => {
		session.factorVerificationAge = [42, -1];
		session.startVerification.mockRejectedValue(apiError('not_enabled', 403));
		const user = signIn();
		mount();
		await run((a) => a.deleteAccount());
		expect(user.delete).toHaveBeenCalledOnce();
	});

	it('refuses when the instance has deletion off', async () => {
		const user = signIn({ deleteSelfEnabled: false });
		mount();
		expect(account!.canDelete).toBe(false);
		await run((a) => a.deleteAccount());
		expect(library.remove).not.toHaveBeenCalled();
		expect(user.delete).not.toHaveBeenCalled();
		expect(clerk.setActive).not.toHaveBeenCalled();
		expect(account).toMatchObject({
			busy: null,
			error: expect.stringMatching(/deleted/),
			failures: 1,
		});
	});

	it('puts the saved teams back and keeps the session when Clerk refuses the delete', async () => {
		signIn({
			delete: vi
				.fn()
				.mockRejectedValue(
					apiError('action_blocked', 403, 'Deletion is blocked.')
				),
		});
		mount();
		await run((a) => a.deleteAccount());
		expect(library.restore).toHaveBeenCalledOnce();
		expect(clerk.setActive).not.toHaveBeenCalled();
		expect(account).toMatchObject({
			error: 'Deletion is blocked.',
			failures: 1,
		});
	});

	it('does nothing while offline', async () => {
		vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		const user = signIn();
		mount();
		await run((a) => a.deleteAccount());
		expect(library.remove).not.toHaveBeenCalled();
		expect(user.delete).not.toHaveBeenCalled();
		expect(account!.error).toBe(AUTH_ERRORS.offline);
	});
});

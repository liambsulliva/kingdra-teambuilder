import { describe, expect, it } from 'vitest';
import { AUTH_ERRORS } from '@/lib/auth/types';
import { useStore } from '@/lib/store';
import { MOCK } from '../helpers/authMock';
import { auth } from '../helpers/env';
import { button, byLabel, click, hasText, openDialog, queryByLabel, renderApp, type, waitFor } from '../helpers/render';

const SIGN_IN = 'Sign in to sync your teams';

/** The input a visible label names, inside the open dialog. */
const field = (label: string) => {
	const dialog = openDialog()!;
	const found = [...dialog.querySelectorAll('label')].find((el) => el.textContent === label);
	if (!found) throw new Error(`No field labelled ${label}`);
	return dialog.querySelector<HTMLInputElement>(`[id="${found.htmlFor}"]`)!;
};
const title = () => openDialog()?.querySelector('h2')?.textContent ?? '';
const alert = () => openDialog()?.querySelector('[role="alert"]')?.textContent ?? '';

const signIn = async (password: string) => {
	await click(byLabel(SIGN_IN));
	type(field('Email'), MOCK.email);
	type(field('Password'), password);
	await click(button('Sign in', openDialog()!));
};

describe('sign-in dialog', () => {
	it('refuses a wrong password with one message that names neither field', async () => {
		await renderApp();
		await signIn('not-the-password');
		await waitFor(() => expect(alert()).toBe(AUTH_ERRORS.credentials));
		expect(field('Email').getAttribute('aria-invalid')).toBe('true');
		expect(field('Password').getAttribute('aria-invalid')).toBe('true');
		expect(auth.isSignedIn).toBe(false);
	});

	it('signs in, swaps the header button for the account menu, and signs out again', async () => {
		await renderApp();
		await signIn(MOCK.password);
		await waitFor(() => expect(byLabel('Account')).toBeTruthy());
		expect(openDialog()).toBeNull();
		expect(queryByLabel(SIGN_IN)).toBeNull();
		await click(byLabel('Account'));
		expect(hasText(MOCK.email, document.querySelector('[role="menu"]')!)).toBe(true);
		await click(button('Sign out'));
		await waitFor(() => expect(byLabel(SIGN_IN)).toBeTruthy());
		expect(queryByLabel('Account')).toBeNull();
	});

	it('creates an account once the emailed code is typed', async () => {
		await renderApp();
		await click(byLabel(SIGN_IN));
		await click(button('Create an account', openDialog()!));
		await waitFor(() => expect(title()).toBe('Create an account'));
		type(field('Email'), 'new-trainer@example.com');
		type(field('Password'), 'long enough');
		await click(button('Create account', openDialog()!));
		await waitFor(() => expect(title()).toBe('Check your email'));
		expect(hasText('new-trainer@example.com', openDialog()!)).toBe(true);
		// A wrong code is refused and the boxes empty for another try.
		type(byLabel('Digit 1', openDialog()!), '111111');
		await waitFor(() => expect(alert()).toBe(AUTH_ERRORS.codeWrong));
		type(byLabel('Digit 1', openDialog()!), MOCK.code);
		await waitFor(() => expect(byLabel('Account')).toBeTruthy());
	});

	it('walks a forgotten password from the email to a new password', async () => {
		await renderApp();
		await click(byLabel(SIGN_IN));
		await click(button('Forgot password?', openDialog()!));
		await waitFor(() => expect(title()).toBe('Reset your password'));
		type(field('Email'), MOCK.email);
		await click(button('Send code', openDialog()!));
		await waitFor(() => expect(title()).toBe('Check your email'));
		type(byLabel('Digit 1', openDialog()!), MOCK.code);
		await waitFor(() => expect(title()).toBe('Set a new password'));
		type(field('New password'), 'a new password');
		await click(button('Set password', openDialog()!));
		await waitFor(() => expect(byLabel('Account')).toBeTruthy());
	});
});

describe('account dialog', () => {
	const manage = async () => {
		auth.isSignedIn = true;
		await renderApp();
		await click(byLabel('Account'));
		await click(button('Manage account'));
		await waitFor(() => expect(openDialog()).toBeTruthy());
	};

	it('opens from the menu and lists every way to sign in', async () => {
		await manage();
		const dialog = openDialog()!;
		expect(hasText('Sign-in methods', dialog)).toBe(true);
		expect(hasText('Google', dialog)).toBe(true);
		expect(hasText('Discord', dialog)).toBe(true);
		expect(document.querySelector('[role="menu"]')).toBeNull();
	});

	it('marks only the current password when it is wrong', async () => {
		await manage();
		await click(button('Change', openDialog()!));
		await waitFor(() => expect(title()).toBe('Change password'));
		type(field('Current password'), 'not-the-password');
		type(field('New password'), 'a new password');
		await click(button('Save password', openDialog()!));
		await waitFor(() => expect(alert()).toBe(AUTH_ERRORS.currentPassword));
		expect(field('Current password').getAttribute('aria-invalid')).toBe('true');
		expect(field('New password').getAttribute('aria-invalid')).toBeNull();
	});

	it('deletes the account only after a second confirmation, then shows the guest header', async () => {
		await manage();
		await click(button('Delete account', openDialog()!));
		await waitFor(() => expect(title()).toBe('Delete your account?'));
		expect(auth.isSignedIn).toBe(true);
		await click(button('Delete account', openDialog()!));
		await waitFor(() => expect(byLabel(SIGN_IN)).toBeTruthy());
		expect(auth.isSignedIn).toBe(false);
	});
});

describe('a provider sign-in that did not finish', () => {
	it('says so once, and takes the flag out of the address', async () => {
		window.history.replaceState(null, '', '/?sign-in=refused');
		await renderApp();
		expect(useStore.getState().toasts.map((t) => t.message)).toEqual([AUTH_ERRORS.provider]);
		expect(window.location.search).toBe('');
		window.history.replaceState(null, '', '/');
	});
});

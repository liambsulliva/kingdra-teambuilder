import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { ClerkAPIResponseError } from '@clerk/nextjs/errors';
import { useClerkAuthFlow } from '../clerkFlow';
import { AUTH_ERRORS } from '../types';

type Result = { error: unknown };
const ok = (): Promise<Result> => Promise.resolve({ error: null });

const clerk = vi.hoisted(() => ({
	signIn: null as unknown,
	signUp: null as unknown,
	session: null as unknown,
	signOut: vi.fn(async () => {}),
	listeners: new Set<() => void>(),
}));

vi.mock('@clerk/nextjs', async () => {
	const { useSyncExternalStore } = await import('react');
	const subscribe = (listener: () => void) => {
		clerk.listeners.add(listener);
		return () => clerk.listeners.delete(listener);
	};
	const useResource = (key: 'signIn' | 'signUp') =>
		useSyncExternalStore(
			subscribe,
			() => clerk[key],
			() => clerk[key]
		);
	return {
		useClerk: () => ({
			signOut: clerk.signOut,
		}),
		useSession: () => ({ session: clerk.session }),
		useSignIn: () => ({ signIn: useResource('signIn') }),
		useSignUp: () => ({ signUp: useResource('signUp') }),
	};
});

const publish = (key: 'signIn' | 'signUp', value: unknown) => {
	clerk[key] = value;
	clerk.listeners.forEach((listener) => listener());
};

const makeSignIn = (id?: string) => ({
	id,
	status: 'needs_identifier',
	supportedSecondFactors: [] as { strategy: string }[],
	password: vi.fn(ok),
	create: vi.fn(ok),
	sso: vi.fn(ok),
	finalize: vi.fn(ok),
	reset: vi.fn(() => {
		signIn = makeSignIn();
		publish('signIn', signIn);
		return ok();
	}),
	mfa: { sendEmailCode: vi.fn(ok), verifyEmailCode: vi.fn(ok) },
	resetPasswordEmailCode: {
		sendCode: vi.fn(ok),
		verifyCode: vi.fn(ok),
		submitPassword: vi.fn(ok),
	},
});

const makeSignUp = () => ({
	id: undefined as string | undefined,
	status: 'missing_requirements',
	create: vi.fn(ok),
	finalize: vi.fn(ok),
	reset: vi.fn(ok),
	verifications: { sendEmailCode: vi.fn(ok), verifyEmailCode: vi.fn(ok) },
});

let signIn: ReturnType<typeof makeSignIn>;
let signUp: ReturnType<typeof makeSignUp>;
const onDone = vi.fn();

const refusal =
	(code: string, paramName?: string, status = 422) =>
	() =>
		Promise.resolve({
			error: new ClerkAPIResponseError('refused', {
				data: [
					{
						code,
						message: 'short',
						long_message: `Clerk says ${code}`,
						meta: { param_name: paramName },
					},
				],
				status,
			}),
		});

const reach =
	(resource: { status: string }, status: string): (() => Promise<Result>) =>
	() => {
		resource.status = status;
		return ok();
	};

const render = () => renderHook(() => useClerkAuthFlow(onDone)).result;

const reset = () => {
	signIn = makeSignIn();
	signUp = makeSignUp();
	clerk.signIn = signIn;
	clerk.signUp = signUp;
	clerk.session = null;
	clerk.signOut.mockClear();
	onDone.mockClear();
};
/** Starts the next case of a looped test from a fresh hook and fresh mocks. */
const startOver = () => {
	cleanup();
	reset();
};

beforeEach(reset);

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('sign in', () => {
	it('activates the session and closes on a right password', async () => {
		signIn.password.mockImplementation(reach(signIn, 'complete'));
		const flow = render();
		await act(() => flow.current.signIn('a@b.co', 'hunter22'));
		expect(signIn.password).toHaveBeenCalledWith({
			emailAddress: 'a@b.co',
			password: 'hunter22',
		});
		expect(signIn.finalize).toHaveBeenCalledOnce();
		expect(onDone).toHaveBeenCalledOnce();
		expect(flow.current.busy).toBeNull();
	});

	it('answers a wrong password and an unknown email with the combined message and counts every failure', async () => {
		for (const code of [
			'form_password_incorrect',
			'form_identifier_not_found',
		]) {
			signIn.password.mockImplementation(refusal(code, 'password'));
			const flow = render();
			await act(() => flow.current.signIn('a@b.co', 'nope'));
			await act(() => flow.current.signIn('a@b.co', 'nope'));
			expect(flow.current.error, code).toBe(AUTH_ERRORS.credentials);
			expect(flow.current.failures, code).toBe(2);
			expect(onDone, code).not.toHaveBeenCalled();
			startOver();
		}
	});

	it('emails a code for a new device or a second factor and finishes with it', async () => {
		for (const status of ['needs_client_trust', 'needs_second_factor']) {
			signIn.supportedSecondFactors = [{ strategy: 'email_code' }];
			signIn.password.mockImplementation(reach(signIn, status));
			const flow = render();
			await act(() => flow.current.signIn('a@b.co', 'hunter22'));
			expect(signIn.mfa.sendEmailCode, status).toHaveBeenCalledOnce();
			expect(flow.current, status).toMatchObject({
				view: 'deviceCode',
				email: 'a@b.co',
				resendIn: 30,
			});

			signIn.mfa.verifyEmailCode.mockImplementation(reach(signIn, 'complete'));
			await act(() => flow.current.submitCode('424242'));
			expect(signIn.mfa.verifyEmailCode, status).toHaveBeenCalledWith({
				code: '424242',
			});
			expect(onDone, status).toHaveBeenCalledOnce();
			startOver();
		}
	});

	it('refuses a second factor it has no view for', async () => {
		signIn.supportedSecondFactors = [{ strategy: 'totp' }];
		signIn.password.mockImplementation(reach(signIn, 'needs_second_factor'));
		const flow = render();
		await act(() => flow.current.signIn('a@b.co', 'hunter22'));
		expect(flow.current).toMatchObject({
			view: 'signIn',
			error: AUTH_ERRORS.provider,
			failures: 1,
		});
	});
});

describe('sign up', () => {
	it('emails a code, then finishes with it', async () => {
		const flow = render();
		act(() => flow.current.go('signUp'));
		await act(() => flow.current.signUp('a@b.co', 'hunter22'));
		expect(signUp.create).toHaveBeenCalledWith({
			emailAddress: 'a@b.co',
			password: 'hunter22',
		});
		expect(flow.current).toMatchObject({
			view: 'verifyEmail',
			email: 'a@b.co',
			resendIn: 30,
		});

		signUp.verifications.verifyEmailCode.mockImplementation(
			refusal('form_code_incorrect', 'code')
		);
		await act(() => flow.current.submitCode('000000'));
		expect(flow.current.error).toBe(AUTH_ERRORS.codeWrong);

		signUp.verifications.verifyEmailCode.mockImplementation(
			reach(signUp, 'complete')
		);
		await act(() => flow.current.submitCode('424242'));
		expect(signUp.finalize).toHaveBeenCalledOnce();
		expect(onDone).toHaveBeenCalledOnce();
	});

	it("maps Clerk's refusals to our messages", async () => {
		const cases: [string, string | undefined, string][] = [
			['form_identifier_exists', 'email_address', AUTH_ERRORS.emailTaken],
			['form_param_format_invalid', 'email_address', AUTH_ERRORS.emailInvalid],
			['form_password_length_too_short', 'password', AUTH_ERRORS.passwordShort],
			['form_password_pwned', 'password', AUTH_ERRORS.passwordBreached],
			['too_many_requests', undefined, AUTH_ERRORS.tooManyTries],
			[
				'sign_up_mode_restricted',
				undefined,
				'Clerk says sign_up_mode_restricted',
			],
		];
		for (const [code, param, message] of cases) {
			signUp.create.mockImplementation(refusal(code, param));
			const flow = render();
			act(() => flow.current.go('signUp'));
			await act(() => flow.current.signUp('a@b.co', 'x'));
			expect(flow.current, code).toMatchObject({
				view: 'signUp',
				error: message,
			});
			startOver();
		}
	});
});

describe('password reset', () => {
	it('goes from the email to the code to the new password, then signs in', async () => {
		const flow = render();
		act(() => flow.current.go('resetRequest'));
		await act(() => flow.current.requestReset('a@b.co'));
		expect(signIn.create).toHaveBeenCalledWith({ identifier: 'a@b.co' });
		expect(signIn.resetPasswordEmailCode.sendCode).toHaveBeenCalledOnce();
		expect(flow.current.view).toBe('resetCode');

		signIn.resetPasswordEmailCode.verifyCode.mockImplementation(
			reach(signIn, 'needs_new_password')
		);
		await act(() => flow.current.submitCode('424242'));
		expect(flow.current.view).toBe('resetPassword');
		expect(onDone).not.toHaveBeenCalled();

		signIn.resetPasswordEmailCode.submitPassword.mockImplementation(
			reach(signIn, 'complete')
		);
		await act(() => flow.current.setPassword('a new password'));
		expect(signIn.finalize).toHaveBeenCalledOnce();
		expect(onDone).toHaveBeenCalledOnce();
	});
});

describe('a locked account', () => {
	it('tells the wrong password that locked it from an ordinary one, and says how long a lock lasts', async () => {
		signIn.password.mockImplementation(() =>
			Promise.resolve({
				error: new ClerkAPIResponseError('locked', {
					data: [
						{
							code: 'form_password_incorrect',
							message: 'Incorrect',
							meta: { remaining_attempts: 0 },
						},
					],
					status: 422,
				}),
			})
		);
		const flow = render();
		await act(() => flow.current.signIn('a@b.co', 'nope'));
		expect(flow.current.error).toBe(
			'Too many wrong tries have locked this account.'
		);

		startOver();
		signIn.password.mockImplementation(() =>
			Promise.resolve({
				error: new ClerkAPIResponseError('locked', {
					data: [
						{
							code: 'user_locked',
							message: 'Account locked',
							meta: { lockout_expires_in_seconds: 3540 },
						},
					],
					status: 403,
				}),
			})
		);
		const timed = render();
		await act(() => timed.current.signIn('a@b.co', 'nope'));
		expect(timed.current.error).toBe(
			'Too many wrong tries have locked this account for 59 minutes.'
		);
	});
});

describe('a compromised password', () => {
	const hold = (updatePassword = vi.fn(async () => {})) => {
		clerk.session = {
			currentTask: { key: 'reset-password' },
			user: { updatePassword },
		};
		return updatePassword;
	};

	it('emails a reset code when the sign-in is refused for it', async () => {
		signIn.password.mockImplementation(refusal('form_password_compromised'));
		const flow = render();
		await act(() => flow.current.signIn('a@b.co', 'leaked'));
		expect(signIn.create).toHaveBeenCalledWith({ identifier: 'a@b.co' });
		expect(signIn.resetPasswordEmailCode.sendCode).toHaveBeenCalledOnce();
		expect(flow.current).toMatchObject({
			view: 'resetCode',
			email: 'a@b.co',
			mustReset: true,
			error: '',
			failures: 0,
		});
		act(() => flow.current.go('signIn'));
		expect(flow.current.mustReset).toBe(false);
	});

	it('asks for a new password while Clerk holds the session back, then finishes', async () => {
		const updatePassword = hold();
		const flow = render();
		expect(flow.current).toMatchObject({
			view: 'resetPassword',
			mustReset: true,
		});
		await act(() => flow.current.setPassword('a new one'));
		expect(updatePassword).toHaveBeenCalledWith({
			newPassword: 'a new one',
			signOutOfOtherSessions: true,
		});
		expect(signIn.resetPasswordEmailCode.submitPassword).not.toHaveBeenCalled();
		expect(onDone).toHaveBeenCalledOnce();
	});

	it('drops the held session when the dialog closes, because Clerk refuses a new sign-in beside it', () => {
		hold();
		const flow = render();
		act(() => flow.current.reset());
		expect(clerk.signOut).toHaveBeenCalledOnce();
	});

	it('starts over when the held sign-in is too old to change the password', async () => {
		hold(
			vi.fn(async () => {
				throw (await refusal('session_reverification_required')()).error;
			})
		);
		const flow = render();
		await act(() => flow.current.setPassword('a new one'));
		expect(clerk.signOut).toHaveBeenCalledOnce();
		expect(flow.current.error).toMatch(/sign in again/);
		expect(onDone).not.toHaveBeenCalled();
	});
});

describe('resend', () => {
	it('waits out 30 seconds by the clock, then sends and counts again', async () => {
		vi.useFakeTimers();
		const flow = render();
		await act(() => flow.current.signUp('a@b.co', 'hunter22'));
		await act(() => flow.current.resendCode());
		expect(signUp.verifications.sendEmailCode).toHaveBeenCalledOnce();

		act(() => void vi.advanceTimersByTime(10_000));
		expect(flow.current.resendIn).toBe(20);

		// a phone that slept through the rest of the wait
		vi.setSystemTime(Date.now() + 60_000);
		act(() => void vi.advanceTimersByTime(1000));
		expect(flow.current.resendIn).toBe(0);

		await act(() => flow.current.resendCode());
		expect(signUp.verifications.sendEmailCode).toHaveBeenCalledTimes(2);
		expect(flow.current).toMatchObject({ view: 'verifyEmail', resendIn: 30 });
	});
});

describe('providers', () => {
	it('leaves the page for Google or Discord and stays busy', async () => {
		for (const provider of ['google', 'discord'] as const) {
			const flow = render();
			await act(() => flow.current.withProvider(provider));
			expect(signIn.sso, provider).toHaveBeenCalledWith({
				strategy: `oauth_${provider}`,
				redirectUrl: '/',
				redirectCallbackUrl: '/sso-callback',
			});
			expect(flow.current.busy).toBe(provider);
			startOver();
		}
	});

	it('starts from a fresh sign-in after a failed password', async () => {
		const failed = makeSignIn('sia_failed');
		signIn = failed;
		clerk.signIn = failed;
		const flow = render();
		await act(() => flow.current.withProvider('google'));
		expect(failed.sso).not.toHaveBeenCalled();
		expect(signIn).not.toBe(failed);
		expect(signIn.sso).toHaveBeenCalledOnce();
	});

	it('reports a provider that is switched off', async () => {
		signIn.sso.mockImplementation(
			refusal('form_param_value_invalid', 'strategy')
		);
		const flow = render();
		await act(() => flow.current.withProvider('discord'));
		expect(flow.current).toMatchObject({
			busy: null,
			error: AUTH_ERRORS.provider,
			failures: 1,
		});
	});
});

describe('connection and cancelling', () => {
	it('says so when the browser is offline or the request fails', async () => {
		const flow = render();
		vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		await act(() => flow.current.signIn('a@b.co', 'hunter22'));
		expect(signIn.password).not.toHaveBeenCalled();
		expect(flow.current.error).toBe(AUTH_ERRORS.offline);

		vi.restoreAllMocks();
		signIn.password.mockRejectedValue(new TypeError('Failed to fetch'));
		await act(() => flow.current.signIn('a@b.co', 'hunter22'));
		expect(flow.current).toMatchObject({
			error: AUTH_ERRORS.offline,
			failures: 2,
		});
	});

	it('clears the error on go, and everything on reset', async () => {
		signIn.password.mockImplementation(refusal('form_password_incorrect'));
		const flow = render();
		await act(() => flow.current.signIn('a@b.co', 'nope'));
		act(() => flow.current.go('signUp'));
		expect(flow.current).toMatchObject({ view: 'signUp', error: '' });

		await act(() => flow.current.signUp('a@b.co', 'hunter22'));
		signUp.id = 'sua_1';
		act(() => flow.current.reset());
		expect(signUp.reset).toHaveBeenCalledOnce();
		expect(flow.current).toMatchObject({
			view: 'signIn',
			email: '',
			error: '',
			failures: 0,
			resendIn: 0,
		});
	});

	it('ignores an answer that lands after the dialog closed', async () => {
		let answer: (result: Result) => void = () => {};
		signUp.create.mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			})
		);
		const flow = render();
		let pending: Promise<void> = Promise.resolve();
		act(() => {
			pending = flow.current.signUp('a@b.co', 'hunter22');
		});
		expect(flow.current.busy).toBe('submit');
		act(() => flow.current.reset());
		await act(async () => {
			answer({ error: null });
			await pending;
		});
		expect(flow.current).toMatchObject({ view: 'signIn', busy: null });
	});
});

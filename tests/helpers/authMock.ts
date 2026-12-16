import { useEffect, useState } from 'react';
import {
	AUTH_ERRORS,
	type Account,
	type AccountBusy,
	type AuthBusy,
	type AuthProvider,
	type AuthView,
	type UseAuthFlow,
} from '@/lib/auth/types';

// what the stand-in accepts, so every refusal can be reached without a real account
export const MOCK = {
	password: 'swiftswim',
	code: '424242',
	email: 'liam@example.com',
	leaked: 'leaked-swim', // the password Clerk calls compromised
};

const RESEND_SECONDS = 30;
const wait = () => new Promise((resolve) => setTimeout(resolve, 0));
const nothing = async () => {};

export const useMockAuthFlow: UseAuthFlow = (onDone) => {
	const [view, setView] = useState<AuthView>('signIn');
	const [email, setEmail] = useState('');
	const [busy, setBusy] = useState<AuthBusy>(null);
	const [error, setError] = useState('');
	const [failures, setFailures] = useState(0);
	const [resendIn, setResendIn] = useState(0);
	const [mustReset, setMustReset] = useState(false);
	useEffect(() => {
		if (!resendIn) return;
		const timer = setTimeout(() => setResendIn(resendIn - 1), 1000);
		return () => clearTimeout(timer);
	}, [resendIn]);

	const run = async (kind: AuthBusy, step: () => string | void) => {
		setBusy(kind);
		setError('');
		await wait();
		setBusy(null);
		const refusal = step();
		if (!refusal) return;
		setError(refusal);
		setFailures((n) => n + 1);
	};
	const sendCode = (address: string, next: AuthView) => {
		setEmail(address);
		setResendIn(RESEND_SECONDS);
		setView(next);
	};
	const go = (next: AuthView) => {
		setError('');
		setView(next);
	};

	return {
		view,
		email,
		busy,
		error,
		failures,
		resendIn,
		lastUsed: 'google',
		mustReset,
		go,
		clearError: () => setError(''),
		signIn: (address, password) =>
			run('submit', () => {
				if (password === MOCK.leaked) {
					setMustReset(true);
					return sendCode(address, 'resetCode');
				}
				if (password !== MOCK.password) return AUTH_ERRORS.credentials;
				if (address.startsWith('new')) return sendCode(address, 'deviceCode');
				onDone();
			}),
		signUp: (address, password) =>
			run('submit', () => {
				if (!/^\S+@\S+\.\S+$/.test(address)) return AUTH_ERRORS.emailInvalid;
				if (address.startsWith('taken')) return AUTH_ERRORS.emailTaken;
				if (password.length < 8) return AUTH_ERRORS.passwordShort;
				sendCode(address, 'verifyEmail');
			}),
		withProvider: (provider) => run(provider, onDone),
		submitCode: (code) =>
			run('submit', () => {
				if (code !== MOCK.code) return AUTH_ERRORS.codeWrong;
				if (view === 'resetCode') return go('resetPassword');
				onDone();
			}),
		resendCode: () => run('resend', () => setResendIn(RESEND_SECONDS)),
		requestReset: (address) =>
			run('submit', () => {
				if (!/^\S+@\S+\.\S+$/.test(address)) return AUTH_ERRORS.emailInvalid;
				sendCode(address, 'resetCode');
			}),
		setPassword: (password) =>
			run('submit', () => {
				if (password.length < 8) return AUTH_ERRORS.passwordShort;
				onDone();
			}),
		reset: () => {
			go('signIn');
			setEmail('');
			setResendIn(0);
		},
	};
};

// an account with a password and Google connected, where nothing is in flight
const idleAccount = (): Account => ({
	email: MOCK.email,
	imageUrl: null,
	hasPassword: true,
	canDelete: true,
	connections: { google: MOCK.email },
	busy: null,
	error: '',
	failures: 0,
	verifying: null,
	resendIn: 0,
	verify: nothing,
	verifyByCode: nothing,
	cancelVerify: () => {},
	clearError: () => {},
	signOut: nothing,
	changePassword: async () => true,
	connect: nothing,
	disconnect: nothing,
	deleteAccount: nothing,
});

export const useMockAccount = (onSignOut: () => void): Account => {
	const [connections, setConnections] = useState<Account['connections']>({
		google: MOCK.email,
	});
	const [busy, setBusy] = useState<AccountBusy>(null);
	const [error, setError] = useState('');
	const [failures, setFailures] = useState(0);
	// deleting asks for a check first, as Clerk does once a sign-in is 10 minutes old
	const [verifying, setVerifying] = useState<Account['verifying']>(null);
	const run = async (kind: AccountBusy, step: () => string | void) => {
		setBusy(kind);
		setError('');
		await wait();
		setBusy(null);
		const refusal = step();
		if (!refusal) return true;
		setError(refusal);
		setFailures((n) => n + 1);
		return false;
	};
	const link = (provider: AuthProvider, address?: string) =>
		setConnections((all) => {
			const next = { ...all };
			if (address) next[provider] = address;
			else delete next[provider];
			return next;
		});
	return {
		...idleAccount(),
		connections,
		busy,
		error,
		failures,
		clearError: () => setError(''),
		signOut: async () => void (await run('signOut', onSignOut)),
		changePassword: (current, next) =>
			run('password', () => {
				if (current !== MOCK.password) return AUTH_ERRORS.currentPassword;
				if (next.length < 8) return AUTH_ERRORS.passwordShort;
			}),
		connect: async (provider) =>
			void (await run(provider, () => link(provider, MOCK.email))),
		disconnect: async (provider) =>
			void (await run(provider, () => link(provider))),
		verifying,
		verify: async (secret) =>
			void (await run('verify', () => {
				if (verifying === 'code' && secret !== MOCK.code)
					return AUTH_ERRORS.codeWrong;
				if (verifying === 'password' && secret !== MOCK.password)
					return AUTH_ERRORS.currentPassword;
				setVerifying(null);
				onSignOut();
			})),
		verifyByCode: async () => setVerifying('code'),
		cancelVerify: () => setVerifying(null),
		deleteAccount: async () => setVerifying('password'),
	};
};

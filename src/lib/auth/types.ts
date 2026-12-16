export type AuthProvider = 'google' | 'discord';

export type AuthView =
	| 'signIn'
	| 'signUp'
	| 'verifyEmail' // the code that confirms a new account's email
	| 'deviceCode' // the code Clerk emails when a password sign-in comes from a new device
	| 'resetRequest'
	| 'resetCode'
	| 'resetPassword';

export type AuthBusy = null | 'submit' | 'resend' | AuthProvider;

export interface AuthFlow {
	view: AuthView;
	email: string; // where the last code went
	busy: AuthBusy;
	error: string; // one message for the whole form, empty when there is none
	failures: number; // goes up on every failed attempt, so the dialog shakes even when the message repeats
	resendIn: number; // seconds until another code can go out
	lastUsed: AuthProvider | 'email' | null; // how this browser last signed in
	mustReset: boolean; // Clerk calls the old password compromised and wants a new one before anything else
	go: (view: 'signIn' | 'signUp' | 'resetRequest') => void;
	clearError: () => void;
	signIn: (email: string, password: string) => Promise<void>;
	signUp: (email: string, password: string) => Promise<void>;
	withProvider: (provider: AuthProvider) => Promise<void>; // leaves the page
	submitCode: (code: string) => Promise<void>;
	resendCode: () => Promise<void>;
	requestReset: (email: string) => Promise<void>;
	setPassword: (password: string) => Promise<void>;
	reset: () => void; // back to signIn with nothing typed, for when the dialog closes
}

//* a hook that runs the sign-in dialog, calling onDone once a session is active
export type UseAuthFlow = (onDone: () => void) => AuthFlow;

export type AccountBusy =
	| null
	| 'signOut'
	| 'password'
	| 'delete'
	| 'verify'
	| 'resend'
	| AuthProvider;

export interface Account {
	email: string;
	imageUrl: string | null; // null when the user has no picture of their own
	hasPassword: boolean;
	canDelete: boolean; // false when the Clerk instance has account deletion off
	connections: Partial<Record<AuthProvider, string>>; // the connected account's email, by provider
	busy: AccountBusy;
	error: string;
	failures: number;
	verifying: null | 'password' | 'code'; // what Clerk needs before it runs the action that was asked for
	resendIn: number;
	verify: (secret: string) => Promise<void>; // the password or the code, then the action carries on
	verifyByCode: () => Promise<void>; // emails a code, first or again
	cancelVerify: () => void; // drops the action
	clearError: () => void;
	signOut: () => Promise<void>;
	changePassword: (current: string, next: string) => Promise<boolean>; // "current" is ignored when hasPassword is false
	connect: (provider: AuthProvider) => Promise<void>; // leaves the page
	disconnect: (provider: AuthProvider) => Promise<void>;
	deleteAccount: () => Promise<void>;
}

//* a hook that returns the signed-in account, or null while signed out or loading
export type UseAccount = () => Account | null;

export const AUTH_ERRORS = {
	credentials: 'Incorrect email or password.',
	emailTaken: 'That email already has an account, so sign in instead.',
	emailInvalid: 'Enter a valid email address.',
	passwordShort: 'Use at least 8 characters.',
	passwordBreached:
		'That password has appeared in a data breach, so pick another.',
	codeWrong: 'That code is incorrect.',
	codeExpired: 'That code expired, so send a new one.',
	tooManyTries: 'Too many tries, so wait a minute and try again.',
	provider: "Kingdra couldn't finish that sign-in, so try again.",
	offline: "Kingdra couldn't reach the sign-in service, so try again.",
	currentPassword: 'Your current password is incorrect.',
	lastMethod: "You can't remove your only way to sign in.",
} as const;

interface Refusal {
	code: string;
	meta?: { remainingAttempts?: number; lockoutExpiresInSeconds?: number };
}

//! the wrong password that locks an account still carries the wrong password code, and only its meta tells
export const isLock = (refusal?: Refusal) =>
	refusal?.code === 'user_locked' || refusal?.meta?.remainingAttempts === 0;

//* says an account is locked, and for how long when Clerk gives a time
export const lockedFor = (refusal: Refusal) => {
	const seconds = refusal.meta?.lockoutExpiresInSeconds;
	if (!seconds) return 'Too many wrong tries have locked this account.';
	const minutes = Math.ceil(seconds / 60);
	const time =
		minutes === 1
			? '1 minute'
			: minutes <= 90
				? `${minutes} minutes`
				: `${Math.ceil(minutes / 60)} hours`;
	return `Too many wrong tries have locked this account for ${time}.`;
};

//* returns which fields a refusal marks, where a refused sign-in marks both so it never says which one was wrong
export const errorMarks = (error: string) => {
	const isEither = error === AUTH_ERRORS.credentials;
	return {
		email: isEither || error === AUTH_ERRORS.emailTaken || error === AUTH_ERRORS.emailInvalid,
		password: isEither || error === AUTH_ERRORS.passwordShort || error === AUTH_ERRORS.passwordBreached,
		current: error === AUTH_ERRORS.currentPassword,
	};
};

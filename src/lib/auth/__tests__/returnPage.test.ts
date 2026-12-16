import { afterEach, describe, expect, it } from 'vitest';
import { refusedUrl } from '../providerRefusal';
import { rememberPage, returnPage } from '../returnPage';

const startAt = (path: string) => {
	window.history.replaceState(null, '', path);
	rememberPage();
};

describe('the page a provider sign-in returns to', () => {
	afterEach(() => window.history.replaceState(null, '', '/'));

	it('is the shared team it started on, refused or not', () => {
		startAt('/t/abcDEF1234');
		expect(returnPage()).toBe('/t/abcDEF1234');
		expect(refusedUrl()).toBe('/t/abcDEF1234?sign-in=refused');
	});

	it('is the app from anywhere else', () => {
		startAt('/');
		expect(returnPage()).toBe('/');
		startAt('/sso-callback');
		expect(refusedUrl()).toBe('/?sign-in=refused');
	});
});

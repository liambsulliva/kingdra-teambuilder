// @vitest-environment node
// The proxy is server middleware. In the default browser-like environment, a production build
// (Vercel sets NODE_ENV=production) resolves Node built-ins such as node:async_hooks to empty
// stubs, and Clerk's `new AsyncLocalStorage()` throws as the module loads.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, type NextFetchEvent } from 'next/server';

// Clerk reads its keys when the module loads, so they are set before the proxy is imported.
// The keys are fakes: the proxy only derives the Frontend API host and passes the secret through.
vi.hoisted(() => {
	process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = 'pk_live_Y2xlcmsuZXhhbXBsZS5jb20k';
	process.env.CLERK_SECRET_KEY = 'sk_live_fake';
});

import proxy, { config } from '@/proxy';

const query = '__clerk_api_version=2026-05-12&_clerk_js_version=6.39.0';
type Upstream = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

// The proxy branch never touches the fetch event, so a stub with waitUntil is enough.
const run = (middleware: typeof proxy, url: string, init?: ConstructorParameters<typeof NextRequest>[1]) =>
	middleware(new NextRequest(url, init), { waitUntil: () => {} } as unknown as NextFetchEvent);

afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	vi.resetModules();
});

describe('Clerk Frontend API proxy', () => {
	// clerk-js sends sign-in and session calls to /__clerk on *.vercel.app. If the matcher
	// drops that path, Next answers 404 before the middleware runs.
	it('is matched by the middleware and forwards /__clerk calls for a live instance', async () => {
		expect(config.matcher).toContain('/__clerk(.*)');
		const upstream = vi.fn<Upstream>(async () => new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } }));
		vi.stubGlobal('fetch', upstream);

		const res = await run(proxy, `https://kingdra.vercel.app/__clerk/v1/client/sign_ins?${query}`, { method: 'POST' });

		expect(upstream).toHaveBeenCalledTimes(1);
		expect(String(upstream.mock.calls[0][0])).toContain('/v1/client/sign_ins');
		expect(res?.status).toBe(200);
		expect(await res?.text()).toBe('{"ok":true}');
	});

	it('leaves development keys talking to Clerk directly', async () => {
		vi.resetModules();
		vi.stubEnv('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'pk_test_Y2xlcmsuZXhhbXBsZS5jb20k');
		const { default: devProxy } = await import('@/proxy');
		const upstream = vi.fn<Upstream>(async () => new Response('{}'));
		vi.stubGlobal('fetch', upstream);

		await run(devProxy, `https://kingdra-git-preview.vercel.app/__clerk/v1/environment?${query}`);

		expect(upstream).not.toHaveBeenCalled();
	});
});

describe('signed-out requests to the share API', () => {
	// Guests create links, so Clerk must hand the request on to the route: no handshake redirect, no 401.
	it('are matched by the proxy, share pages are not, and they reach the route with live and development keys', async () => {
		expect(config.matcher.some((m) => new RegExp(`^${m}$`).test('/api/shares'))).toBe(true);
		expect(config.matcher.some((m) => new RegExp(`^${m}$`).test('/t/abcDEF1234'))).toBe(false);

		const cases = [
			['live keys', 'pk_live_Y2xlcmsuZXhhbXBsZS5jb20k', 'sk_live_fake'],
			['development keys', 'pk_test_Y2xlcmsuZXhhbXBsZS5jb20k', 'sk_test_fake'],
		];
		for (const [name, publishableKey, secretKey] of cases) {
			vi.resetModules();
			vi.stubEnv('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', publishableKey);
			vi.stubEnv('CLERK_SECRET_KEY', secretKey);
			const { default: guestProxy } = await import('@/proxy');
			const upstream = vi.fn<Upstream>(async () => new Response('{}'));
			vi.stubGlobal('fetch', upstream);

			const res = await run(guestProxy, 'https://kingdra.vercel.app/api/shares', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: '{"team":{}}',
			});

			expect(res?.status, name).toBe(200);
			// Clerk passes a request on by rewriting it to its own address with the auth state attached.
			expect(res?.headers.get('x-middleware-rewrite'), name).toBe('https://kingdra.vercel.app/api/shares');
			expect(res?.headers.get('x-clerk-auth-status'), name).toBe('signed-out');
			expect(res?.headers.get('location'), name).toBeNull();
			expect(upstream, name).not.toHaveBeenCalled();
		}
	});
});

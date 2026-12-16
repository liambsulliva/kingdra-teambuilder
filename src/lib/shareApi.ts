import type { Team } from './model';
import { SLUG_PATTERN, type ShareLink, type SharedTeam } from './share';

export class ShareError extends Error {
	constructor(
		readonly status: number // 0 when the server couldn't be reached
	) {
		super(`Share request failed (${status})`);
	}
}

const call = async (path: string, method = 'GET', body?: { team: Team }) => {
	const res = await fetch(path, {
		method,
		...(body && {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		}),
	}).catch(() => {
		throw new ShareError(0);
	});
	if (!res.ok) throw new ShareError(res.status);
	return res;
};

export const listLinks = async () => {
	const res = await call('/api/shares');
	return ((await res.json()) as { links: ShareLink[] }).links;
};

export const createLink = async (team: Team) => {
	const res = await call('/api/shares', 'POST', { team });
	return ((await res.json()) as { link: ShareLink }).link;
};

export const updateLink = async (slug: string, team: Team) => {
	const res = await call(`/api/shares/${slug}`, 'PUT', { team });
	return ((await res.json()) as { link: ShareLink }).link;
};

export const stopLink = async (slug: string) => {
	await call(`/api/shares/${slug}`, 'DELETE').catch((error) => {
		// another device already stopped it
		if (!(error instanceof ShareError) || error.status !== 404) throw error;
	});
};

export type SharedResult = { team: Team } | 'gone' | 'failed';

export const loadShared = async (slug: string): Promise<SharedResult> => {
	if (!SLUG_PATTERN.test(slug)) return 'gone';
	try {
		const res = await call(`/api/shares/${slug}`);
		return { team: ((await res.json()) as SharedTeam).team };
	} catch (error) {
		return error instanceof ShareError && error.status === 404
			? 'gone'
			: 'failed';
	}
};

const GUEST_LINKS_KEY = 'kingdra.guestLinks';

export type ShareLinks = Record<string, ShareLink>;

export const isLive = ({ expiresAt }: ShareLink) =>
	expiresAt === undefined || expiresAt > Date.now();

export const byTeam = (links: ShareLink[]): ShareLinks =>
	Object.fromEntries(links.map((link) => [link.teamId, link]));

export const readGuestLinks = (): ShareLinks => {
	try {
		const saved = JSON.parse(localStorage.getItem(GUEST_LINKS_KEY) ?? '[]');
		return byTeam((saved as ShareLink[]).filter(isLive));
	} catch {
		return {};
	}
};

export const saveGuestLink = (link: ShareLink) => {
	const links = { ...readGuestLinks(), [link.teamId]: link };
	try {
		localStorage.setItem(GUEST_LINKS_KEY, JSON.stringify(Object.values(links)));
	} catch {
		// full or blocked storage forgets the link on reload
	}
};

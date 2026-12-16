import { createHmac } from 'node:crypto';
import { isIPv6 } from 'node:net';
import dbConnect, { Share, ShareLimit, type ShareRecord } from './db';
import type { Team } from './model';
import {
	SLUG_PATTERN,
	newSlug,
	sanitizeTeam,
	teamHash,
	type ShareLink,
	type SharedTeam,
} from './share';

export const MAX_ACCOUNT_LINKS = 100;
export const GUEST_LINK_DAYS = 30;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MAX_GUEST_LINKS_PER_HOUR = 10;
const MAX_GUEST_LINKS_PER_DAY = 40;
const MAX_ALL_GUEST_LINKS_PER_DAY = 500; // about 60 MB over the 30 days they last

export const getShare = async (slug: string): Promise<SharedTeam | null> => {
	if (!SLUG_PATTERN.test(slug)) return null;
	await dbConnect();
	const share = await Share.findOne({ slug }).lean<ShareRecord>();
	const team = sanitizeTeam(share?.team);
	if (!share || !team) return null;
	const expiresAt = share.expiresAt?.getTime();
	// MongoDB sweeps expired records late
	if (expiresAt !== undefined && expiresAt <= Date.now()) return null;
	return {
		slug,
		team,
		updatedAt: share.updatedAt.getTime(),
		...(expiresAt !== undefined && { expiresAt }),
	};
};

const toLink = (share: ShareRecord): ShareLink => ({
	slug: share.slug,
	teamId: share.teamId,
	updatedAt: share.updatedAt.getTime(),
	hash: teamHash(share.team),
	...(share.expiresAt && { expiresAt: share.expiresAt.getTime() }),
});

const findLink = async (ownerId: string, teamId: string) => {
	const share = await Share.findOne({ ownerId, teamId }).lean<ShareRecord>();
	return share && toLink(share);
};

const isDuplicate = (error: unknown) =>
	(error as { code?: number } | null)?.code === 11000;

const insertShare = async (
	fields: Pick<ShareRecord, 'teamId' | 'team' | 'ownerId' | 'expiresAt'>
): Promise<ShareLink> => {
	for (let attempt = 1; ; attempt++) {
		try {
			return toLink(await Share.create({ ...fields, slug: newSlug() }));
		} catch (error) {
			if (!isDuplicate(error) || attempt === 3) throw error;
			// a second press of Share got there first, or the slug is taken
			const link =
				fields.ownerId && (await findLink(fields.ownerId, fields.teamId));
			if (link) return link;
		}
	}
};

export const listLinks = async (ownerId: string): Promise<ShareLink[]> => {
	await dbConnect();
	const shares = await Share.find({ ownerId }).lean<ShareRecord[]>();
	return shares.map(toLink);
};

//* returns null when the account has no links left
export const createAccountLink = async (
	ownerId: string,
	team: Team
): Promise<ShareLink | null> => {
	await dbConnect();
	const link = await findLink(ownerId, team.id);
	if (link) return link;
	if ((await Share.countDocuments({ ownerId })) >= MAX_ACCOUNT_LINKS)
		return null;
	return insertShare({ ownerId, teamId: team.id, team });
};

//* returns the part of an address one visitor can't change, which is the first half of an IPv6 address
const visitorAddress = (ip: string) => {
	const address = ip.split('%')[0];
	if (!isIPv6(address)) return ip;
	// URL writes every spelling of an address the same way
	const short = new URL(`http://[${address}]`).hostname.slice(1, -1);
	const [start, end] = short
		.split('::')
		.map((half) => half.split(':').filter(Boolean));
	const zeros = Array(8 - start.length - (end?.length ?? 0)).fill('0');
	const groups = [...start, ...zeros, ...(end ?? [])];
	if (groups.slice(0, 6).join(':') === '0:0:0:0:0:ffff')
		return groups
			.slice(6)
			.map((group) => parseInt(group, 16))
			.flatMap((pair) => [pair >> 8, pair & 255])
			.join('.');
	return `${groups.slice(0, 4).join(':')}::/64`;
};

//* counts one more link in this period and returns whether that is too many
const isOverLimit = async (
	key: string,
	name: string,
	length: number,
	max: number
) => {
	const period = Math.floor(Date.now() / length);
	const limit = await ShareLimit.findOneAndUpdate(
		{ _id: `${key}:${name}:${period}` },
		{
			$inc: { count: 1 },
			$setOnInsert: { expiresAt: new Date((period + 1) * length) },
		},
		{ upsert: true, returnDocument: 'after' }
	).lean();
	return (limit?.count ?? 1) > max;
};

//* counts one new link, and stores the visitor's address only as an HMAC
const isOverGuestLimit = async (ip: string) => {
	const visitor = createHmac('sha256', process.env.CLERK_SECRET_KEY!)
		.update(`share-limit:${visitorAddress(ip)}`)
		.digest('hex');
	// the shared count goes last, so a blocked visitor can't use it up
	return (
		(await isOverLimit(visitor, 'hour', HOUR, MAX_GUEST_LINKS_PER_HOUR)) ||
		(await isOverLimit(visitor, 'day', DAY, MAX_GUEST_LINKS_PER_DAY)) ||
		(await isOverLimit('all', 'day', DAY, MAX_ALL_GUEST_LINKS_PER_DAY))
	);
};

//* returns null when this visitor, or all guests together, made too many links
export const createGuestLink = async (
	ip: string,
	team: Team
): Promise<ShareLink | null> => {
	await dbConnect();
	if (await isOverGuestLimit(ip)) return null;
	const expiresAt = new Date(Date.now() + GUEST_LINK_DAYS * DAY);
	return insertShare({ teamId: team.id, team, expiresAt });
};

export interface UpdatedLink {
	link: ShareLink;
	previousUpdatedAt: number;
}

//* returns null unless the account owns this slug and shared this same team under it
export const updateLink = async (
	ownerId: string,
	slug: string,
	team: Team
): Promise<UpdatedLink | null> => {
	await dbConnect();
	const updatedAt = new Date();
	const before = await Share.findOneAndUpdate(
		{ slug, ownerId, teamId: team.id },
		{ $set: { team, updatedAt } },
		{ returnDocument: 'before', timestamps: false }
	).lean<ShareRecord>();
	if (!before) return null;
	return {
		link: toLink({ ...before, team, updatedAt }),
		previousUpdatedAt: before.updatedAt.getTime(),
	};
};

//* returns when the deleted link was last updated, or null if the account doesn't own it
export const deleteLink = async (
	ownerId: string,
	slug: string
): Promise<number | null> => {
	await dbConnect();
	const before = await Share.findOneAndDelete({
		slug,
		ownerId,
	}).lean<ShareRecord>();
	return before && before.updatedAt.getTime();
};

export const isOwner = async (ownerId: string, slug: string) => {
	await dbConnect();
	return !!(await Share.exists({ slug, ownerId }));
};

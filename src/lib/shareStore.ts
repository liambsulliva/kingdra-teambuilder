import { createHmac } from 'node:crypto';
import { isIPv6 } from 'node:net';
import { revalidatePath } from 'next/cache';
import type { QueryFilter, UpdateQuery } from 'mongoose';
import dbConnect, { Share, ShareLimit, type ShareRecord } from './db';
import type { Team } from './model';
import {
	SLUG_PATTERN,
	newSlug,
	sanitizeTeam,
	sharePath,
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

const LIVE = { deletedAt: null }; // also matches records without the field
const HIDDEN = { deletedAt: { $ne: null } };

type PageKey = Pick<ShareRecord, 'slug' | 'updatedAt'>;

//* clears the cached page and the preview image, whose address ends in the link's last update time
const clearPage = ({ slug, updatedAt }: PageKey) => {
	revalidatePath(sharePath(slug));
	revalidatePath(`${sharePath(slug)}/opengraph-image/${updatedAt.getTime()}`);
};

export const getShare = async (slug: string): Promise<SharedTeam | null> => {
	if (!SLUG_PATTERN.test(slug)) return null;
	await dbConnect();
	const share = await Share.findOne({ slug }).lean<ShareRecord>();
	const team = sanitizeTeam(share?.team);
	if (!share || !team || share.deletedAt) return null;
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
	const share = await Share.findOne({
		ownerId,
		teamId,
		...LIVE,
	}).lean<ShareRecord>();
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
	const shares = await Share.find({ ownerId, ...LIVE }).lean<ShareRecord[]>();
	return shares.map(toLink);
};

//* copies the team into the matching link and shows it if it was hidden, or returns null when nothing matches
const replaceTeam = async (
	query: QueryFilter<ShareRecord>,
	team: Team
): Promise<ShareLink | null> => {
	const updatedAt = new Date();
	const before = await Share.findOneAndUpdate(
		query,
		{ $set: { team, updatedAt }, $unset: { deletedAt: 1 } },
		{ returnDocument: 'before', timestamps: false }
	).lean<ShareRecord>();
	if (!before) return null;
	clearPage(before);
	return toLink({ ...before, team, updatedAt });
};

//* checks again after a save, because requests that arrive together all pass the first check
const isOverCap = async (ownerId: string) => {
	if ((await Share.countDocuments({ ownerId, ...LIVE })) > MAX_ACCOUNT_LINKS)
		return true;
	// makes room by dropping hidden links, so bringing them back can't pass the cap either
	if ((await Share.countDocuments({ ownerId })) > MAX_ACCOUNT_LINKS)
		await Share.deleteMany({ ownerId, ...HIDDEN });
	return false;
};

//* returns null when the account has no links left
export const createAccountLink = async (
	ownerId: string,
	team: Team
): Promise<ShareLink | null> => {
	await dbConnect();
	const link = await findLink(ownerId, team.id);
	if (link) return link;
	if ((await Share.countDocuments({ ownerId, ...LIVE })) >= MAX_ACCOUNT_LINKS)
		return null;
	const shown = await replaceTeam(
		{ ownerId, teamId: team.id, ...HIDDEN },
		team
	);
	const created =
		shown ?? (await insertShare({ ownerId, teamId: team.id, team }));
	if (!(await isOverCap(ownerId))) return created;
	await deleteLink(ownerId, created.slug);
	return null;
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

//* returns null unless the account owns this slug and shared this same team under it
export const updateLink = async (
	ownerId: string,
	slug: string,
	team: Team
): Promise<ShareLink | null> => {
	await dbConnect();
	return replaceTeam({ slug, ownerId, teamId: team.id, ...LIVE }, team);
};

//* returns false if the account doesn't own the link
export const deleteLink = async (ownerId: string, slug: string) => {
	await dbConnect();
	const before = await Share.findOneAndDelete({
		slug,
		ownerId,
		...LIVE,
	}).lean<ShareRecord>();
	if (before) clearPage(before);
	return !!before;
};

const setAccountLinks = async (
	ownerId: string,
	update: UpdateQuery<ShareRecord>
) => {
	await dbConnect();
	const pages = await Share.find({ ownerId }, 'slug updatedAt').lean<
		PageKey[]
	>();
	try {
		// keeps updatedAt, because the preview image's address is made from it
		await Share.updateMany({ ownerId }, update, { timestamps: false });
	} finally {
		pages.forEach(clearPage);
	}
};

//* takes every link of an account offline, and MongoDB deletes them a day later
export const hideAccountLinks = (ownerId: string) =>
	setAccountLinks(ownerId, { $set: { deletedAt: new Date() } });

export const showAccountLinks = (ownerId: string) =>
	setAccountLinks(ownerId, { $unset: { deletedAt: 1 } });

export const isOwner = async (ownerId: string, slug: string) => {
	await dbConnect();
	return !!(await Share.exists({ slug, ownerId, ...LIVE }));
};

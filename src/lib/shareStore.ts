import { createHmac } from 'node:crypto';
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
const GUEST_LIMITS = [
	{ name: 'hour', length: HOUR, max: 10 },
	{ name: 'day', length: DAY, max: 40 },
];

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

//* counts one new link against the visitor's address, which is only stored as an HMAC
const isOverGuestLimit = async (ip: string) => {
	const visitor = createHmac('sha256', process.env.CLERK_SECRET_KEY!)
		.update(`share-limit:${ip}`)
		.digest('hex');
	const now = Date.now();
	for (const { name, length, max } of GUEST_LIMITS) {
		const period = Math.floor(now / length);
		const limit = await ShareLimit.findOneAndUpdate(
			{ _id: `${visitor}:${name}:${period}` },
			{
				$inc: { count: 1 },
				$setOnInsert: { expiresAt: new Date((period + 1) * length) },
			},
			{ upsert: true, returnDocument: 'after' }
		).lean();
		if ((limit?.count ?? 1) > max) return true;
	}
	return false;
};

//* returns null when the visitor has made too many links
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

import dbConnect, { Share, type ShareRecord } from './db';
import { SLUG_PATTERN, sanitizeTeam, type SharedTeam } from './share';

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

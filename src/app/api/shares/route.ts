import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import {
	MAX_ACCOUNT_LINKS,
	createAccountLink,
	createGuestLink,
	listLinks,
} from '@/lib/shareStore';
import { fail } from './fail';
import { readTeam } from './readTeam';

export const GET = async () => {
	const { userId } = await auth();
	if (!userId) return fail(401, 'Unauthorized');
	return NextResponse.json({ links: await listLinks(userId) });
};

export const POST = async (request: Request) => {
	const { userId } = await auth();
	const team = await readTeam(request);
	if (!team) return fail(400, 'Invalid team');
	if (userId) {
		const link = await createAccountLink(userId, team);
		if (!link)
			return fail(409, `You can share up to ${MAX_ACCOUNT_LINKS} teams`);
		return NextResponse.json({ link });
	}
	// Vercel overwrites this header, so a visitor can't choose their own address
	const forwarded = request.headers.get('x-forwarded-for') ?? '';
	const link = await createGuestLink(forwarded.split(',')[0].trim(), team);
	if (!link) return fail(429, 'Too many new links, try again later');
	return NextResponse.json({ link });
};

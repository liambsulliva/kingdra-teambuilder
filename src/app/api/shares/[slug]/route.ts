import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { SLUG_PATTERN } from '@/lib/share';
import { deleteLink, getShare, isOwner, updateLink } from '@/lib/shareStore';
import { fail } from '../fail';
import { readTeam } from '../readTeam';

interface Context {
	params: Promise<{ slug: string }>;
}

const notFound = () => fail(404, 'Link not found');

const refuse = async (userId: string, slug: string) => {
	if (await isOwner(userId, slug))
		return fail(400, 'This link belongs to another team');
	return (await getShare(slug))
		? fail(403, "You can't change this link")
		: notFound();
};

export const GET = async (_request: Request, { params }: Context) => {
	const share = await getShare((await params).slug);
	return share ? NextResponse.json(share) : notFound();
};

export const PUT = async (request: Request, { params }: Context) => {
	const { userId } = await auth();
	if (!userId) return fail(401, 'Unauthorized');
	const { slug } = await params;
	if (!SLUG_PATTERN.test(slug)) return notFound();
	const team = await readTeam(request);
	if (!team) return fail(400, 'Invalid team');
	const link = await updateLink(userId, slug, team);
	return link ? NextResponse.json({ link }) : refuse(userId, slug);
};

export const DELETE = async (_request: Request, { params }: Context) => {
	const { userId } = await auth();
	if (!userId) return fail(401, 'Unauthorized');
	const { slug } = await params;
	if (!SLUG_PATTERN.test(slug)) return notFound();
	return (await deleteLink(userId, slug))
		? new NextResponse(null, { status: 204 })
		: refuse(userId, slug);
};

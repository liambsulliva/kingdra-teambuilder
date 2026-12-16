import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { SLUG_PATTERN, sharePath } from '@/lib/share';
import { deleteLink, getShare, isOwner, updateLink } from '@/lib/shareStore';
import { fail } from '../fail';
import { readTeam } from '../readTeam';

interface Context {
	params: Promise<{ slug: string }>;
}

const notFound = () => fail(404, 'Link not found');

//* clears the cached page and the preview image, whose address ends in the previous update time
const refresh = (slug: string, previousUpdatedAt: number) => {
	revalidatePath(sharePath(slug));
	revalidatePath(`${sharePath(slug)}/opengraph-image/${previousUpdatedAt}`);
};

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
	const updated = await updateLink(userId, slug, team);
	if (!updated) return refuse(userId, slug);
	refresh(slug, updated.previousUpdatedAt);
	return NextResponse.json({ link: updated.link });
};

export const DELETE = async (_request: Request, { params }: Context) => {
	const { userId } = await auth();
	if (!userId) return fail(401, 'Unauthorized');
	const { slug } = await params;
	if (!SLUG_PATTERN.test(slug)) return notFound();
	const previousUpdatedAt = await deleteLink(userId, slug);
	if (previousUpdatedAt === null) return refuse(userId, slug);
	refresh(slug, previousUpdatedAt);
	return new NextResponse(null, { status: 204 });
};

import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import dbConnect, { User } from '@/lib/db';
import { hideAccountLinks, showAccountLinks } from '@/lib/shareStore';
import { normalizeLibrary } from '@/lib/model';
import { migrateLegacy, type LegacyPokemon } from '@/lib/migrate';

export async function GET() {
	const { userId } = await auth();
	if (!userId) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
	await dbConnect();
	const user = await User.findOne({ clerkUserId: userId }).lean<{
		library?: unknown;
		pokemonParty?: LegacyPokemon[][];
		teamNames?: string[];
	}>();
	if (!user) return NextResponse.json({ library: null });
	if (user.library) return NextResponse.json({ library: normalizeLibrary(user.library) });
	if (user.pokemonParty?.length) {
		return NextResponse.json({ library: migrateLegacy(user.teamNames, user.pokemonParty), migrated: true });
	}
	return NextResponse.json({ library: null });
}

export async function PUT(request: Request) {
	const { userId } = await auth();
	if (!userId) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
	let body: { library?: unknown };
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ message: 'Invalid JSON' }, { status: 400 });
	}
	if (!body.library) return NextResponse.json({ message: 'Missing library' }, { status: 400 });
	const library = normalizeLibrary(body.library);
	library.updatedAt = Date.now();
	await dbConnect();
	const { upsertedCount } = await User.updateOne({ clerkUserId: userId }, { $set: { library } }, { upsert: true });
	if (upsertedCount) {
		// A library that had to be created may be the undo of a delete, so the links that delete hid come back too.
		// The library is saved by now, so a failure here doesn't fail the save.
		try {
			await showAccountLinks(userId);
		} catch (error) {
			console.error('Could not show the share links again', error);
		}
	}
	return NextResponse.json({ updatedAt: library.updatedAt });
}

/**
 * Removes everything saved for the account. The account dialog calls it just before it deletes the Clerk user.
 *
 * Links are only hidden, since Clerk can still refuse and the dialog then saves the library back. They go first, so a
 * failure keeps the library and a second try finishes the job.
 */
export async function DELETE() {
	const { userId } = await auth();
	if (!userId) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
	try {
		await hideAccountLinks(userId);
		await dbConnect();
		await User.deleteOne({ clerkUserId: userId });
	} catch (error) {
		// Next drops the cleared share pages when a route throws, so this answers instead.
		console.error('Could not delete the account data', error);
		return NextResponse.json({ message: 'Delete failed' }, { status: 500 });
	}
	return NextResponse.json({ deleted: true });
}

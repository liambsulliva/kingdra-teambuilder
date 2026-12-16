import mongoose, { type Model } from 'mongoose';
import type { Team } from './model';

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
	throw new Error(
		'Please define the MONGODB_URI environment variable inside .env.local'
	);
}

const UserSchema = new mongoose.Schema({
	clerkUserId: { type: String, unique: true },
	// Redesign: the whole library (teams with mode/format, boxes) as one document.
	library: { type: mongoose.Schema.Types.Mixed, default: null },
	// Pre-redesign fields, read once for migration.
	pokemonParty: { type: mongoose.Schema.Types.Mixed, default: undefined },
	teamNames: [String],
});

const User = mongoose.models.User || mongoose.model('User', UserSchema);

export interface ShareRecord {
	slug: string;
	ownerId?: string; // absent on a guest link
	teamId: string;
	team: Team;
	createdAt: Date;
	updatedAt: Date;
	expiresAt?: Date; // absent on an account link, which never expires
	deletedAt?: Date; // set while the owner's account is being deleted
}

const ShareSchema = new mongoose.Schema<ShareRecord>(
	{
		slug: { type: String, required: true, unique: true },
		ownerId: String,
		teamId: { type: String, required: true },
		team: { type: mongoose.Schema.Types.Mixed, required: true },
		expiresAt: { type: Date, expires: 0 },
		deletedAt: { type: Date, expires: 24 * 60 * 60 },
	},
	{ timestamps: true }
);
// partial, so guest links never collide with each other
ShareSchema.index(
	{ ownerId: 1, teamId: 1 },
	{
		unique: true,
		partialFilterExpression: { ownerId: { $type: 'string' } },
	}
);

const Share =
	(mongoose.models.Share as Model<ShareRecord> | undefined) ||
	mongoose.model<ShareRecord>('Share', ShareSchema);

export interface ShareLimitRecord {
	_id: string;
	count: number;
	expiresAt: Date;
}

const ShareLimitSchema = new mongoose.Schema<ShareLimitRecord>({
	_id: String,
	count: { type: Number, default: 0 },
	expiresAt: { type: Date, expires: 0 },
});

const ShareLimit =
	(mongoose.models.ShareLimit as Model<ShareLimitRecord> | undefined) ||
	mongoose.model<ShareLimitRecord>('ShareLimit', ShareLimitSchema);

// One connection attempt shared by every request (and kept across dev hot reloads). With
// bufferCommands off, a request that skipped ahead of a pending connect would query a closed
// connection, so each waits on the same promise.
const cache = globalThis as typeof globalThis & { mongoosePending?: Promise<typeof mongoose> | null };

const dbConnect = (): Promise<typeof mongoose> => {
	if (mongoose.connection.readyState === 1) return Promise.resolve(mongoose);
	cache.mongoosePending ??= mongoose
		.connect(MONGODB_URI!, {
			bufferCommands: false,
			serverSelectionTimeoutMS: 5000,
			socketTimeoutMS: 45000,
		})
		.catch((error) => {
			// A failed attempt (e.g. a DNS timeout) must not stick: the next request tries again.
			cache.mongoosePending = null;
			throw error;
		});
	return cache.mongoosePending;
};

export default dbConnect;
export { Share, ShareLimit, User };

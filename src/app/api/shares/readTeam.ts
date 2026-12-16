import type { Team } from '@/lib/model';
import { sanitizeTeam } from '@/lib/share';

const MAX_BODY_BYTES = 64 * 1024; // a full team is about 4 KB

//* returns null when the body is cut off or too large, isn't JSON or holds no usable team
export const readTeam = async (request: Request): Promise<Team | null> => {
	if (!request.body) return null;
	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	try {
		// counts while it reads, because Content-Length can be missing
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > MAX_BODY_BYTES) {
				await reader.cancel();
				return null;
			}
			chunks.push(value);
		}
		const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
		return sanitizeTeam(body?.team);
	} catch {
		return null;
	}
};

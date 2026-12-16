import { afterEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	Reflect.deleteProperty(globalThis, 'mongoosePending');
});
// Concurrent requests must wait on one connect: with bufferCommands off, a request that skips ahead queries a closed connection.
describe('dbConnect', () => {
	it('shares one attempt and retries after a failure', async () => {
		vi.stubEnv('MONGODB_URI', 'mongodb://nowhere.invalid/db');
		const connect = vi
			.spyOn(mongoose, 'connect')
			.mockRejectedValueOnce(new Error('querySrv ETIMEOUT'))
			.mockResolvedValue(mongoose);
		const { default: dbConnect } = await import('@/lib/db');
		const a = dbConnect();
		const b = dbConnect();
		expect(a).toBe(b);
		await expect(a).rejects.toThrow('ETIMEOUT');
		expect(connect).toHaveBeenCalledTimes(1);
		await expect(dbConnect()).resolves.toBe(mongoose);
		expect(connect).toHaveBeenCalledTimes(2);
	});
});

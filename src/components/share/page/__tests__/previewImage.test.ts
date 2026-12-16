// @vitest-environment node
import { crc32, deflateSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { newSet, newTeam } from '@/lib/model';
import { drawableText } from '../drawableText';
import { pngBounds } from '../pngBounds';
import { previewImage } from '../previewImage';

const chunk = (name: string, body: Buffer) => {
	const head = Buffer.alloc(4);
	head.writeUInt32BE(body.length);
	const named = Buffer.concat([Buffer.from(name, 'latin1'), body]);
	const check = Buffer.alloc(4);
	check.writeUInt32BE(crc32(named));
	return Buffer.concat([head, named, check]);
};

/** A 4-bit palette PNG, the format of PokeAPI's older sprites, with color 0 transparent. */
const palettePng = (rows: number[][]) => {
	const size = Buffer.alloc(13);
	size.writeUInt32BE(rows[0].length, 0);
	size.writeUInt32BE(rows.length, 4);
	size.set([4, 3, 0, 0, 0], 8);
	const pixels = rows.flatMap((row) => [
		0,
		...Array.from(
			{ length: row.length / 2 },
			(_, i) => (row[i * 2] << 4) | row[i * 2 + 1]
		),
	]);
	return Buffer.concat([
		Buffer.from('89504e470d0a1a0a', 'hex'),
		chunk('IHDR', size),
		chunk('PLTE', Buffer.from([0, 0, 0, 255, 0, 0])),
		chunk('tRNS', Buffer.from([0])),
		chunk('IDAT', deflateSync(Buffer.from(pixels))),
		chunk('IEND', Buffer.alloc(0)),
	]);
};

const sprite = palettePng([
	[0, 0, 0, 0],
	[0, 1, 0, 0],
	[0, 1, 1, 0],
	[0, 0, 0, 0],
]);

const team = newTeam({
	name: 'Rain',
	members: ['Kingdra', 'Pelipper', 'Great Tusk'].map((name) => newSet(name)),
});

const sizeOf = async (image: Response) => {
	const png = Buffer.from(await image.arrayBuffer());
	expect(png.toString('latin1', 1, 4)).toBe('PNG');
	return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

// next/og loads its own wasm through fetch, so only web addresses are faked
const realFetch = globalThis.fetch;
const fakeWeb = (answer: () => Response) =>
	vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) =>
		String(url).startsWith('http') ? answer() : realFetch(url, init)
	);

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it('finds the visible pixels of a padded sprite', () => {
	expect(pngBounds(sprite)).toEqual({ width: 4, height: 4, box: [1, 1, 3, 3] });
});

it('renders the team at 1200 by 630', async () => {
	fakeWeb(() => new Response(new Uint8Array(sprite)));
	expect(await sizeOf(await previewImage(team))).toEqual([1200, 630]);
});

it('asks for the sprite of a Pokémon from outside the generation', async () => {
	const asked: string[] = [];
	vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
		if (!String(url).startsWith('http')) return realFetch(url, init);
		asked.push(String(url));
		return new Response(new Uint8Array(sprite));
	});
	const members = [newSet('Raichu-Mega-X')];
	const old = newTeam({ gen: 1, format: 'gen1ou', members });
	expect(await sizeOf(await previewImage(old))).toEqual([1200, 630]);
	expect(asked).toHaveLength(1);
});

it('still renders when every sprite fails to load or is damaged', async () => {
	fakeWeb(() => {
		throw new Error('offline');
	});
	expect(await sizeOf(await previewImage(team))).toEqual([1200, 630]);
	fakeWeb(() => new Response('not a png'));
	expect(await sizeOf(await previewImage(team))).toEqual([1200, 630]);
});

/** Answers sprites, and leaves every other web request to `other`. */
const fakeHosts = (other: () => Promise<Response>) => {
	const asked: string[] = [];
	vi.stubGlobal('fetch', (url: string | URL, init?: RequestInit) => {
		const address = String(url);
		if (!address.startsWith('http')) return realFetch(url, init);
		if (address.includes('/sprites/'))
			return Promise.resolve(new Response(new Uint8Array(sprite)));
		asked.push(address);
		return other();
	});
	return asked;
};

const never = () => new Promise<Response>(() => {});
const offline = () => Promise.reject(new Error('offline'));

it('renders a name with emoji when the emoji host fails', async () => {
	const asked = fakeHosts(offline);
	const image = await previewImage({ ...team, name: 'Rain 🌧' });
	expect(image.headers.get('content-type')).toBe('image/png');
	expect(await sizeOf(image)).toEqual([1200, 630]);
	expect(asked).not.toHaveLength(0);
});

it.each(['Rain 🎲', '雨のチーム', 'فريق المطر'])(
	'renders a fallback PNG for %s after the font or emoji request stalls',
	async (name) => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		const request = Promise.withResolvers<void>();
		fakeHosts(() => {
			request.resolve();
			return never();
		});
		const image = previewImage({ ...team, name });
		await request.promise;
		await vi.advanceTimersByTimeAsync(3000);
		expect(await sizeOf(await image)).toEqual([1200, 630]);
	}
);

it('shares one three-second deadline across sprites and fallback requests', async () => {
	const shinyTeam = {
		...team,
		members: team.members.map((member) => ({ ...member, shiny: true })),
	};
	const controller = new AbortController();
	const timeout = vi
		.spyOn(AbortSignal, 'timeout')
		.mockReturnValue(controller.signal);
	const signals: (AbortSignal | null | undefined)[] = [];
	vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
		if (!String(url).startsWith('http')) return realFetch(url, init);
		signals.push(init?.signal);
		if (signals.length === team.members.length) controller.abort();
		controller.signal.throwIfAborted();
		return new Promise<Response>((_, reject) => {
			controller.signal.addEventListener(
				'abort',
				() => reject(controller.signal.reason),
				{ once: true }
			);
		});
	});
	expect(await sizeOf(await previewImage(shinyTeam))).toEqual([1200, 630]);
	expect(timeout).toHaveBeenCalledExactlyOnceWith(3000);
	expect(signals).toHaveLength(team.members.length * 2);
	signals.forEach((signal) => expect(signal).toBe(controller.signal));
});

it('keeps only text the bundled fonts can draw', async () => {
	expect(drawableText('Rain 🌧 team ©')).toBe('Rain team');
	expect(drawableText('雨のチーム')).toBe('');
	const codes = Array.from({ length: 0x3000 }, (_, code) => code + 1);
	const kept = codes.map((code) => drawableText(String.fromCodePoint(code)));
	const drawable = [...new Set(kept)].filter(Boolean);
	expect(drawable.length).toBeGreaterThan(200);
	const asked = fakeHosts(offline);
	for (let at = 0; at < drawable.length; at += 60) {
		const name = drawable.slice(at, at + 60).join('');
		await sizeOf(await previewImage({ ...team, name }));
	}
	expect(asked).toEqual([]);
}, 30_000);

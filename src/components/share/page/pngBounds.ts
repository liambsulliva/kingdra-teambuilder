import { inflateSync } from 'node:zlib';

export interface PngBounds {
	width: number;
	height: number;
	/** Left, top, right and bottom of the visible pixels. */
	box: [number, number, number, number];
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const PALETTE = 3;

const chunksOf = (png: Buffer) => {
	const data: Buffer[] = [];
	let alpha: Buffer | null = null;
	let at = 8;
	while (at + 8 <= png.length) {
		const length = png.readUInt32BE(at);
		const name = png.toString('latin1', at + 4, at + 8);
		const body = png.subarray(at + 8, at + 8 + length);
		if (name === 'IDAT') data.push(body);
		if (name === 'tRNS') alpha = body;
		at += length + 12;
	}
	return { pixels: inflateSync(Buffer.concat(data)), alpha };
};

const paeth = (left: number, up: number, corner: number) => {
	const guess = left + up - corner;
	const [toLeft, toUp, toCorner] = [left, up, corner].map((v) =>
		Math.abs(guess - v)
	);
	if (toLeft <= toUp && toLeft <= toCorner) return left;
	return toUp <= toCorner ? up : corner;
};

//* finds a sprite's visible pixels, because PokeAPI pads every sprite to 96 by 96 and the feet have to touch the line
export const pngBounds = (png: Buffer): PngBounds => {
	const width = png.readUInt32BE(16);
	const height = png.readUInt32BE(20);
	const full: PngBounds = { width, height, box: [0, 0, width, height] };
	const depth = png[24];
	const type = png[25];
	const isInterlaced = png[28] !== 0;
	const hasAlpha = type === PALETTE || type === 4 || type === 6;
	if (isInterlaced || !hasAlpha) return full;

	const { pixels, alpha } = chunksOf(png);
	const channels = CHANNELS[type];
	const step = Math.max(1, (channels * depth) >> 3);
	const stride = Math.ceil((width * channels * depth) / 8);
	const alphaAt = (row: Buffer, x: number) => {
		if (type !== PALETTE)
			return row[((x * channels + channels - 1) * depth) / 8];
		const shift = 8 - depth - ((x * depth) % 8);
		const index = (row[(x * depth) >> 3] >> shift) & ((1 << depth) - 1);
		return alpha?.[index] ?? 255;
	};

	let [left, top, right, bottom] = [width, height, 0, 0];
	let previous = Buffer.alloc(stride);
	for (let y = 0; y < height; y++) {
		const start = y * (stride + 1);
		const filter = pixels[start];
		const row = Buffer.from(pixels.subarray(start + 1, start + 1 + stride));
		for (let i = 0; i < stride; i++) {
			const before = i >= step ? row[i - step] : 0;
			const corner = i >= step ? previous[i - step] : 0;
			const up = previous[i];
			const added = [
				0,
				before,
				up,
				(before + up) >> 1,
				paeth(before, up, corner),
			][filter];
			row[i] += added;
		}
		for (let x = 0; x < width; x++) {
			if (!alphaAt(row, x)) continue;
			left = Math.min(left, x);
			right = Math.max(right, x + 1);
			top = Math.min(top, y);
			bottom = y + 1;
		}
		previous = row;
	}
	return right ? { width, height, box: [left, top, right, bottom] } : full;
};

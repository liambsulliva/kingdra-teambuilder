import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { formatLabel } from '@/lib/dex';
import type { PokemonSet, Team } from '@/lib/model';
import { frontSprite, staticSprite } from '@/lib/sprites';
import { TYPE_COLORS } from '@/lib/typeColors';
import { findSpecies } from './dexFallback';
import { drawableText } from './drawableText';
import { pngBounds, type PngBounds } from './pngBounds';

export const PREVIEW_SIZE = { width: 1200, height: 630 };

const CELL_WIDTH = 176;
const CELL_HEIGHT = 230;
const MAX_SCALE = 3;
const SPRITE_TIMEOUT = 3000;
const DRAW_TIMEOUT = 3000;

const fontFile = (name: string) =>
	readFile(join(process.cwd(), 'src/components/share/page/fonts', name));

const loadAssets = async () => {
	const [head, text, logo] = await Promise.all([
		fontFile('StackSansHeadline-SemiBold.ttf'),
		fontFile('StackSansText-Medium.ttf'),
		readFile(join(process.cwd(), 'public/brand/kingdra@2x.png')),
	]);
	return { head, text, logo: dataUri(logo) };
};

const dataUri = (png: Buffer) =>
	`data:image/png;base64,${png.toString('base64')}`;

interface Sprite extends PngBounds {
	src: string;
}

const fetchSprite = async (
	url: string,
	signal: AbortSignal
): Promise<Sprite | null> => {
	try {
		const res = await fetch(url, { signal });
		if (!res.ok) return null;
		const png = Buffer.from(await res.arrayBuffer());
		return { src: dataUri(png), ...pngBounds(png) };
	} catch {
		return null;
	}
};

const spriteFor = async (
	team: Team,
	member: PokemonSet,
	signal: AbortSignal
) => {
	const species = findSpecies(team, member.species);
	if (!species) return null;
	const urls = new Set([
		staticSprite(species, false, member.shiny),
		frontSprite(species),
		frontSprite({ name: species.baseSpecies, num: species.num }),
	]);
	for (const url of urls) {
		const sprite = await fetchSprite(url, signal);
		if (sprite) return sprite;
	}
	return null;
};

const SpriteArt = ({ sprite }: { sprite: Sprite }) => {
	const [left, top, right, bottom] = sprite.box;
	const scale = Math.min(
		CELL_WIDTH / (right - left),
		CELL_HEIGHT / (bottom - top),
		MAX_SCALE
	);
	return (
		<div
			style={{
				display: 'flex',
				position: 'relative',
				overflow: 'hidden',
				width: (right - left) * scale,
				height: (bottom - top) * scale,
			}}
		>
			{/* eslint-disable-next-line @next/next/no-img-element */}
			<img
				alt=''
				src={sprite.src}
				width={sprite.width * scale}
				height={sprite.height * scale}
				style={{
					position: 'absolute',
					left: -left * scale,
					top: -top * scale,
					imageRendering: 'pixelated',
				}}
			/>
		</div>
	);
};

const nameSize = (name: string) => {
	if (name.length > 34) return 64;
	return name.length > 18 ? 84 : 104;
};

interface Drawing {
	team: Team;
	assets: Awaited<ReturnType<typeof loadAssets>>;
	sprites: (Sprite | null)[];
}

const draw = ({ team, assets: { head, text, logo }, sprites }: Drawing) =>
	new ImageResponse(
		(
			<div
				style={{
					display: 'flex',
					flexDirection: 'column',
					justifyContent: 'space-between',
					width: '100%',
					height: '100%',
					padding: '52px 52px 56px',
					background: '#FFFFFF',
					color: '#0A0A0A',
					fontFamily: 'Stack Sans Text',
				}}
			>
				<div style={{ display: 'flex', justifyContent: 'space-between' }}>
					<div style={{ display: 'flex', flexDirection: 'column', width: 940 }}>
						<div
							style={{
								display: 'block',
								fontFamily: 'Stack Sans Headline',
								fontSize: nameSize(team.name),
								lineHeight: 1.04,
								letterSpacing: '-0.035em',
								wordBreak: 'break-word',
								lineClamp: 2,
							}}
						>
							{team.name}
						</div>
						<div style={{ fontSize: 34, color: '#6B6B70', marginTop: 16 }}>
							{formatLabel(team)}
						</div>
					</div>
					{/* eslint-disable-next-line @next/next/no-img-element */}
					<img
						alt=''
						src={logo}
						width={76}
						height={76}
						style={{ imageRendering: 'pixelated' }}
					/>
				</div>
				<div style={{ display: 'flex', gap: 8 }}>
					{team.members.map((member, index) => {
						const sprite = sprites[index];
						const types = findSpecies(team, member.species)?.types ?? [
							'Normal',
						];
						return (
							<div
								key={member.uid}
								style={{
									display: 'flex',
									flexDirection: 'column',
									width: CELL_WIDTH,
								}}
							>
								<div
									style={{
										display: 'flex',
										height: CELL_HEIGHT,
										alignItems: 'flex-end',
										justifyContent: 'center',
									}}
								>
									{sprite ? (
										<SpriteArt sprite={sprite} />
									) : (
										<div
											style={{
												paddingBottom: 12,
												fontSize: 26,
												lineHeight: 1.15,
												textAlign: 'center',
											}}
										>
											{member.species}
										</div>
									)}
								</div>
								<div style={{ display: 'flex', height: 12 }}>
									{types.map((type) => (
										<div
											key={type}
											style={{
												flex: 1,
												background: TYPE_COLORS[type] ?? TYPE_COLORS.Normal,
											}}
										/>
									))}
								</div>
							</div>
						);
					})}
				</div>
			</div>
		),
		{
			...PREVIEW_SIZE,
			fonts: [
				{ name: 'Stack Sans Headline', data: head, weight: 600 },
				{ name: 'Stack Sans Text', data: text, weight: 500 },
			],
		}
	);

//* next/og downloads emoji and extra fonts with no time limit, so a stalled or failed one counts as a failure here
const pngInTime = async (image: Response) => {
	let timer: NodeJS.Timeout | undefined;
	const late = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error('Too slow')), DRAW_TIMEOUT);
	});
	try {
		return await Promise.race([image.arrayBuffer(), late]);
	} finally {
		clearTimeout(timer);
	}
};

export const previewImage = async (team: Team) => {
	// one limit for every sprite and its fallbacks, because they all come from the same host
	const signal = AbortSignal.timeout(SPRITE_TIMEOUT);
	const [assets, sprites] = await Promise.all([
		loadAssets(),
		Promise.all(team.members.map((member) => spriteFor(team, member, signal))),
	]);
	const image = draw({ team, assets, sprites });
	try {
		return new Response(await pngInTime(image), { headers: image.headers });
	} catch {
		const name = drawableText(team.name) || 'Pokémon team';
		return draw({ team: { ...team, name }, assets, sprites });
	}
};

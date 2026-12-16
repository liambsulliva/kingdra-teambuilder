import {
	iconSprite,
	iconStyle,
	POKEBALL,
	type SpeciesRef,
} from '@/lib/sprites';

const SIZE = 32; // the party row's icon size

const MemberIcon = ({ species }: { species: SpeciesRef }) => {
	const sprite = iconSprite(species);
	const style = sprite
		? iconStyle(sprite, SIZE)
		: { background: `url(${POKEBALL.bw}) center / contain no-repeat` };
	return (
		<span
			aria-hidden
			className='pixelated block shrink-0'
			style={{ ...style, width: SIZE, height: SIZE }}
		/>
	);
};

export default MemberIcon;

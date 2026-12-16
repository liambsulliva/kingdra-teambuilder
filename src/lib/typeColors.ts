export const TYPE_COLORS: Record<string, string> = {
	Normal: '#9FA19F',
	Fire: '#D92426',
	Water: '#2980EF',
	Electric: '#FAC000',
	Grass: '#3FA129',
	Ice: '#3DCEF3',
	Fighting: '#FF8000',
	Poison: '#9141CB',
	Ground: '#915121',
	Flying: '#81B9EF',
	Psychic: '#EF4179',
	Bug: '#91A119',
	Rock: '#AFA981',
	Ghost: '#704170',
	Dragon: '#5060E1',
	Dark: '#624D4E',
	Steel: '#60A1B8',
	Fairy: '#EF70EF',
	Stellar: '#40B5A5',
	'???': '#68A090',
};

const luminance = (hex: string) => {
	const c = [1, 3, 5]
		.map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
		.map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
	return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};

/**
 * White or near-black, whichever contrasts more with the type color. The badge text is 11–12 px, so it needs
 * WCAG AA's 4.5:1, and both choices clear it for every type (Fire is set just dark enough for white).
 */
export const typeText = (type: string) => {
	const bg = luminance(TYPE_COLORS[type] ?? '#9FA19F');
	const against = (text: number) => (Math.max(text, bg) + 0.05) / (Math.min(text, bg) + 0.05);
	return against(1) >= against(luminance('#0A0A0A')) ? '#FFFFFF' : '#0A0A0A';
};

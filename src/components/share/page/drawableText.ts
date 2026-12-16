//* the characters both bundled fonts have, leaving out © and ®, which next/og downloads as emoji
const MISSING_GLYPHS = /[^ -~¡-¨ª-¬¯-´¶-ēĖ-ķĹ-ľŁ-ňŌ-ťŨ-ž–—‘-‚“-„…]/gu;

//* drops whatever the image could only draw with a downloaded font or emoji
export const drawableText = (text: string) =>
	text
		.normalize('NFC')
		.replace(MISSING_GLYPHS, '')
		.replace(/ {2,}/g, ' ')
		.trim();

import { describe, expect, it } from 'vitest';
import { animatedSprite, bwSprite, cardSources } from '../sprites';

const pikachu = { name: 'Pikachu', num: 25 };
const lechonk = { name: 'Lechonk', num: 915 };

describe('card art sources', () => {
	it('leads with the picked set and falls back to the other', () => {
		expect(cardSources(pikachu, 'bw')[0]).toBe(bwSprite(pikachu));
		const [first, second] = cardSources(pikachu, 'xy');
		expect(first).toBe(animatedSprite(pikachu));
		expect(second).toBe(bwSprite(pikachu));
		// Lechonk (#915) has no Black/White sprite, so the X/Y model is the next source.
		expect(cardSources(lechonk, 'bw')[1]).toBe(animatedSprite(lechonk));
	});

	it('uses the back and shiny variants of the chosen set, with no front sprite on the back view', () => {
		expect(cardSources(pikachu, 'xy', true)[0]).toContain('other/showdown/back/25.gif');
		expect(cardSources(pikachu, 'bw', false, true)[0]).toContain('black-white/animated/shiny/25.gif');
		expect(cardSources(pikachu, 'xy', true).some((u) => u.endsWith('/pokemon/25.png'))).toBe(false);
	});
});

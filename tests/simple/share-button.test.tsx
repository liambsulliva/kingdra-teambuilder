import { describe, expect, it } from 'vitest';
import { useStore } from '@/lib/store';
import { byLabel, byName, click, renderApp } from '../helpers/render';

const store = () => useStore.getState();

describe('the Share button on the open team', () => {
	it('explains an empty team, and opens the dialog for one with Pokémon', async () => {
		await renderApp();
		await click(byLabel('Share team'));
		expect(store().dialog).toBeNull();
		expect(store().toasts.at(-1)).toMatchObject({
			kind: 'error',
			message: 'This team has no Pokémon to share',
		});
		await click(byName('Add Garchomp'));
		await click(byLabel('Share team'));
		expect(store().dialog).toBe('share');
	});
});

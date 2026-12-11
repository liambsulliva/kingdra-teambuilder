import { expect, it } from 'vitest';
import { DraftSetupDialog } from '@/components/draft/DraftDialogs';
import { emptyLibrary } from '@/lib/model';
import { useStore } from '@/lib/store';
import { resetStore } from '../helpers/env';
import { byLabel, button, click, flush, openDialog, queryByLabel, render, type } from '../helpers/render';

it('goes back from the Drafteon import to the main modal and keeps what was typed there', async () => {
	resetStore(emptyLibrary());
	useStore.setState({ dialog: 'draftSetup' });
	render(<DraftSetupDialog />);
	type(byLabel('Google Sheets link'), 'my sheet');
	click(button('Import from Drafteon'));
	expect(queryByLabel('Script output')).not.toBeNull();
	click(byLabel('Back'));
	await flush();
	expect(queryByLabel('Script output')).toBeNull();
	expect(useStore.getState().dialog).toBe('draftSetup');
	expect(openDialog()).not.toBeNull();
	expect(byLabel<HTMLInputElement>('Google Sheets link').value).toBe('my sheet');
});

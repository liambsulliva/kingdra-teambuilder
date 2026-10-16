import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IconButton } from '../IconButton';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
	(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	container = document.createElement('div');
	document.body.appendChild(container);
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
	container.remove();
});

const hover = (el: Element) => act(() => void el.dispatchEvent(new Event('pointerover', { bubbles: true })));
const unhover = (el: Element) => act(() => void el.dispatchEvent(new Event('pointerout', { bubbles: true })));
const tipOf = () => document.querySelector<HTMLElement>('[role="tooltip"]');

describe('IconButton tooltip', () => {
	it('is not shown until the pointer is over the button', () => {
		act(() => root.render(<IconButton icon='close' label='Release Latias' tooltip='above' />));
		expect(tipOf()).toBeNull();
		hover(container.querySelector('button')!);
		expect(tipOf()?.textContent).toBe('Release Latias');
		unhover(container.querySelector('button')!);
		expect(tipOf()).toBeNull();
	});

	it('is portalled out of an overflow-clipped row, so the row cannot cut it off', () => {
		act(() =>
			root.render(
				<div style={{ overflowX: 'auto', overflowY: 'hidden' }}>
					<IconButton icon='captain' label='Unmark as Tera Captain' tooltip='above' />
				</div>
			)
		);
		hover(container.querySelector('button')!);
		const tip = tipOf()!;
		expect(tip).not.toBeNull();
		expect(container.contains(tip)).toBe(false);
		expect(tip.parentElement).toBe(document.body);
	});

	it('goes into an open dialog, so it stays on top of the dialog’s top layer', () => {
		act(() =>
			root.render(
				<dialog open>
					<IconButton icon='close' label='Release Latias' tooltip='below' />
				</dialog>
			)
		);
		hover(container.querySelector('button')!);
		const tip = tipOf()!;
		expect(tip.parentElement?.tagName).toBe('DIALOG');
	});

	it('places an above tooltip over its button, and a below tooltip under it', () => {
		act(() => root.render(<IconButton icon='close' label='Above' tooltip='above' />));
		hover(container.querySelector('button')!);
		expect(tipOf()!.style.transform).toContain('translate(-50%, -100%)');
		unhover(container.querySelector('button')!);
		act(() => root.render(<IconButton icon='close' label='Below' tooltip='below' />));
		hover(container.querySelector('button')!);
		expect(tipOf()!.style.transform).toContain('translate(-50%, 0)');
	});

	it('shows nothing when the tooltip is off', () => {
		act(() => root.render(<IconButton icon='close' label='Quiet' tooltip='none' />));
		hover(container.querySelector('button')!);
		expect(tipOf()).toBeNull();
	});
});

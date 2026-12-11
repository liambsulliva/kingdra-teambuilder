import { Fragment } from 'react';
import { Icon, type IconName } from './Icon';

/** Keys drawn as a glyph. Any other key shows its name. */
const GLYPHS: Record<string, IconName> = { Cmd: 'key-command', Option: 'key-option', Shift: 'key-shift', Enter: 'key-enter' };

interface KeysProps {
	/** Keys pressed together, such as ['Ctrl', 'Shift', 'J']. */
	keys: string[];
}

/** A key or shortcut inside a sentence, one keycap per key. Screen readers hear "Ctrl+Shift+J". */
export function Keys({ keys }: KeysProps) {
	return (
		<span className='inline-flex items-center gap-0.5 whitespace-nowrap align-middle'>
			{keys.map((key, i) => (
				<Fragment key={key}>
					{i > 0 && <span className='sr-only'>+</span>}
					<kbd title={key} className='inline-flex h-5 min-w-5 items-center justify-center rounded border border-b-2 border-line bg-hover px-1 font-sans text-[11px] font-medium leading-none'>
						{GLYPHS[key] ? (
							<>
								<Icon name={GLYPHS[key]} size={12} />
								<span className='sr-only'>{key}</span>
							</>
						) : (
							key
						)}
					</kbd>
				</Fragment>
			))}
		</span>
	);
}

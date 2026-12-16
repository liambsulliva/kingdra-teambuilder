'use client';

import { useId, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Reveal } from '@/components/ui/motion-ui';

export const RISE = 'animate-[rise_200ms_cubic-bezier(0.22,1,0.36,1)]';

const INPUT =
	'h-8 w-full min-w-0 rounded-md border bg-bg px-3 text-base outline-none transition-colors placeholder:text-muted';
const edge = (isInvalid?: boolean) =>
	isInvalid
		? 'border-danger focus:border-danger'
		: 'border-line focus:border-accent';

interface TextFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
	label: string;
	aside?: React.ReactNode; // sits at the right end of the label row
	hint?: string;
	isInvalid?: boolean;
}

interface LabelledProps {
	id: string;
	label: string;
	aside?: React.ReactNode;
	hint?: string;
	children: React.ReactNode;
}

// the aside sits in the label row but follows the input in the DOM, so Tab goes from one field to the next
const Labelled = ({ id, label, aside, hint, children }: LabelledProps) => (
	<div className='grid min-w-0 grid-cols-[1fr_auto] items-baseline gap-x-3 gap-y-2'>
		<label htmlFor={id} className='col-start-1 row-start-1 text-xs font-medium'>
			{label}
		</label>
		<div className='relative col-span-2 row-start-2'>{children}</div>
		{aside && <div className='col-start-2 row-start-1'>{aside}</div>}
		{/* the negative margin takes back the grid's row gap, and the padding inside gives it again, so a closed hint leaves no space */}
		<Reveal show={!!hint} grow className='col-span-2 row-start-3 -mt-2'>
			<span className='block pt-2 text-xs text-muted'>{hint}</span>
		</Reveal>
	</div>
);

export const TextField = ({ label, aside, hint, isInvalid, className = '', ...rest }: TextFieldProps) => {
	const id = useId();
	return (
		<Labelled id={id} label={label} aside={aside} hint={hint}>
			<input id={id} aria-invalid={isInvalid || undefined} data-autofocus={rest.autoFocus || undefined} className={`${INPUT} ${edge(isInvalid)} ${className}`} {...rest} />
		</Labelled>
	);
};

export const PasswordField = ({ label, aside, hint, isInvalid, ...rest }: TextFieldProps) => {
	const id = useId();
	const [isShown, setIsShown] = useState(false);
	return (
		<Labelled id={id} label={label} aside={aside} hint={hint}>
			<input id={id} type={isShown ? 'text' : 'password'} aria-invalid={isInvalid || undefined} data-autofocus={rest.autoFocus || undefined} className={`${INPUT} pr-9 ${edge(isInvalid)}`} {...rest} />
			<button
				type='button'
				aria-label='Show password'
				aria-pressed={isShown}
				onClick={() => setIsShown(!isShown)}
				className={`squishy absolute right-1 top-1 inline-flex size-6 items-center justify-center rounded transition-colors ${isShown ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-hover hover:text-fg'}`}
			>
				<Icon name='eye' />
			</button>
		</Labelled>
	);
};

export const CODE_LENGTH = 6;

interface CodeBoxesProps {
	value: string;
	onChange: (code: string) => void;
	onComplete?: (code: string) => void;
	isInvalid?: boolean;
	disabled?: boolean;
	autoFocus?: boolean;
}

//* six one-digit boxes that read as one field, so typing, backspace, arrows and a pasted code all cross the boxes
export const CodeBoxes = ({
	value,
	onChange,
	onComplete,
	isInvalid,
	disabled,
	autoFocus,
}: CodeBoxesProps) => {
	const boxes = useRef<(HTMLInputElement | null)[]>([]);
	const focus = (i: number) => boxes.current[Math.min(CODE_LENGTH - 1, Math.max(0, i))]?.focus();
	const write = (next: string) => {
		const code = next.replace(/\D/g, '').slice(0, CODE_LENGTH);
		onChange(code);
		focus(code.length);
		if (code.length === CODE_LENGTH) onComplete?.(code);
	};
	return (
		<div role='group' aria-label='Verification code' className='flex justify-between'>
			{Array.from({ length: CODE_LENGTH }, (_, i) => (
				<input
					key={i}
					ref={(el) => {
						boxes.current[i] = el;
					}}
					aria-label={`Digit ${i + 1}`}
					aria-invalid={isInvalid || undefined}
					inputMode='numeric'
					autoComplete={i === 0 ? 'one-time-code' : 'off'}
					autoFocus={autoFocus && i === 0}
					data-autofocus={(autoFocus && i === 0) || undefined}
					disabled={disabled}
					value={value[i] ?? ''}
					data-filled={value[i] ? '' : undefined}
					onChange={(e) => {
						let typed = e.target.value.replace(/\D/g, '');
						// a digit typed beside the one already in the box replaces it
						if (value[i] && typed.length === 2) typed = typed.replace(value[i], '');
						if (!typed) return;
						// a paste or an autofilled code lands in one box, so spread it from there
						write(value.slice(0, i) + typed + value.slice(i + typed.length));
					}}
					onKeyDown={(e) => {
						if (e.key === 'Backspace') {
							e.preventDefault();
							const at = value[i] ? i : i - 1;
							if (at < 0) return;
							onChange(value.slice(0, at) + value.slice(at + 1));
							focus(at);
						}
						if (e.key === 'ArrowLeft') focus(i - 1);
						if (e.key === 'ArrowRight') focus(i + 1);
					}}
					className='code-box size-11 shrink-0 rounded-md border border-line bg-bg text-center text-[18px] font-medium tabular-nums'
				/>
			))}
		</div>
	);
};

export const FormError = ({ message }: { message: string }) => {
	if (!message) return null;
	return (
		<p
			role='alert'
			className={`flex items-start gap-1.5 text-xs text-danger ${RISE}`}
		>
			<Icon name='warning' className='mt-px shrink-0' />
			{message}
		</p>
	);
};

export const TextLink = ({
	className = '',
	...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
	<button
		type='button'
		className={`squishy rounded text-xs font-medium hover:underline disabled:text-muted disabled:no-underline ${className}`}
		{...rest}
	/>
);

import { Button } from '@/components/ui/controls';
import { CODE_LENGTH, CodeBoxes, FormError, TextLink } from './fields';

interface CodeStepProps {
	intro: string; // the line above the address
	email: string;
	code: string;
	onCode: (code: string) => void;
	onComplete: (code: string) => void;
	onResend: () => void;
	error: string;
	failures: number;
	resendIn: number;
	busy: 'submit' | 'resend' | null;
}

//* the emailed code, its error and the resend link, for a form that submits it
export const CodeStep = ({
	intro,
	email,
	code,
	onCode,
	onComplete,
	onResend,
	error,
	failures,
	resendIn,
	busy,
}: CodeStepProps) => (
	<>
		<p className='text-base text-muted'>
			{intro}
			<span className='block truncate text-fg'>{email}</span>
		</p>
		<CodeBoxes
			key={failures}
			autoFocus
			value={code}
			onChange={onCode}
			onComplete={onComplete}
			isInvalid={!!error}
			disabled={busy === 'submit'}
		/>
		<FormError message={error} />
		<div className='flex flex-wrap items-center gap-2 pt-1'>
			<TextLink
				disabled={busy !== null || resendIn > 0}
				onClick={onResend}
				className='tabular-nums'
			>
				{busy === 'resend'
					? 'Sending'
					: resendIn > 0
						? `Send a new code in ${resendIn}s`
						: 'Send a new code'}
			</TextLink>
			<span className='flex-1' />
			<Button
				type='submit'
				variant='accent'
				icon='check'
				disabled={busy !== null || code.length < CODE_LENGTH}
			>
				{busy === 'submit' ? 'Checking' : 'Verify'}
			</Button>
		</div>
	</>
);

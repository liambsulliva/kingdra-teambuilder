import { SignInButton } from '@clerk/nextjs';
import { Icon } from '@/components/ui/Icon';

interface SignInLinkProps {
	onOpen: () => void;
}

const SignInLink = ({ onOpen }: SignInLinkProps) => (
	<SignInButton mode='modal'>
		<button
			type='button'
			onClick={onOpen}
			className='inline-flex items-center gap-1.5 text-xs font-medium hover:underline max-md:min-h-[40px]'
		>
			<Icon name='sign-in' />
			Sign in to manage links
		</button>
	</SignInButton>
);

export default SignInLink;

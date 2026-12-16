import { Show } from '@clerk/nextjs';
import { Icon } from '@/components/ui/Icon';
import { useStore } from '@/lib/store';

interface SignInLinkProps {
	onOpen: () => void;
}

const SignInLink = ({ onOpen }: SignInLinkProps) => {
	const setDialog = useStore((s) => s.setDialog);
	return (
		<Show when='signed-out'>
			<button
				type='button'
				onClick={() => {
					onOpen();
					setDialog('signIn');
				}}
				className='inline-flex items-center gap-1.5 text-xs font-medium hover:underline max-md:min-h-[40px]'
			>
				<Icon name='sign-in' />
				Sign in to manage links
			</button>
		</Show>
	);
};

export default SignInLink;

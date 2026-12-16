import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ExpiryGate from '@/components/share/page/ExpiryGate';
import MissingTeam from '@/components/share/page/MissingTeam';
import SharedTeamPage from '@/components/share/page/SharedTeamPage';
import { loadShare } from '@/components/share/page/loadShare';
import { formatLabel } from '@/lib/dex';

interface PageProps {
	params: Promise<{ slug: string }>;
}

export const revalidate = 86400; // a day, so a guest link's page goes away after it expires

//* with no slugs known at build time, each page renders on its first visit and is cached
export const generateStaticParams = () => [];

export const generateMetadata = async ({
	params,
}: PageProps): Promise<Metadata> => {
	const share = await loadShare((await params).slug);
	const robots = { index: false, follow: false };
	if (!share) return { title: 'No team at this link - Kingdra', robots };
	const { team } = share;
	const title = `${team.name} - Kingdra`;
	const species = team.members.map((member) => member.species).join(', ');
	const description = `${formatLabel(team)}: ${species}`;
	return {
		title,
		description,
		robots,
		openGraph: { title: team.name, description, siteName: 'Kingdra' },
		twitter: { card: 'summary_large_image' },
	};
};

const Page = async ({ params }: PageProps) => {
	const share = await loadShare((await params).slug);
	if (!share) notFound();
	const page = <SharedTeamPage {...share} />;
	if (share.expiresAt === undefined) return page;
	return (
		<ExpiryGate expiresAt={share.expiresAt} fallback={<MissingTeam />}>
			{page}
		</ExpiryGate>
	);
};

export default Page;

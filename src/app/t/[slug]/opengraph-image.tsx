import { notFound } from 'next/navigation';
import {
	PREVIEW_SIZE,
	previewImage,
} from '@/components/share/page/previewImage';
import { loadShare } from '@/components/share/page/loadShare';

export const revalidate = 86400; // the same day as the page

interface ImageParams {
	params: Promise<{ slug: string }>;
}

//* chat apps cache a preview by its URL, so the id changes whenever the team does
export const generateImageMetadata = async ({ params }: ImageParams) => {
	const share = await loadShare((await params).slug);
	if (!share) return [];
	return [
		{
			id: String(share.updatedAt),
			alt: share.team.members.map((member) => member.species).join(', '),
			size: PREVIEW_SIZE,
			contentType: 'image/png',
		},
	];
};

const Image = async ({
	params,
	id,
}: ImageParams & { id: Promise<string | number> }) => {
	const share = await loadShare((await params).slug);
	// any other id would render and cache one more copy of the same image
	if (!share || String(await id) !== String(share.updatedAt)) notFound();
	return previewImage(share.team);
};

export default Image;

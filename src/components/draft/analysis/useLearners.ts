'use client';

import { useEffect, useState } from 'react';
import { loadLearners, type Learners, type SidePick } from '@/lib/draft/analysis';
import type { Team } from '@/lib/model';

//* returns the support moves each pick can learn, null while the learnsets load, or 'failed'
export const useLearners = (team: Team, picks: SidePick[]) => {
	const wanted = `${team.format}:${picks.map((pick) => pick.species).join()}`;
	const [loaded, setLoaded] = useState<{ key: string; learners: Learners | 'failed' } | null>(null);
	useEffect(() => {
		let isLive = true;
		const load = async () => {
			let learners: Learners | 'failed';
			try {
				learners = await loadLearners(team, picks.map((pick) => pick.species));
			} catch {
				learners = 'failed';
			}
			if (isLive) setLoaded({ key: wanted, learners });
		};
		void load();
		return () => {
			isLive = false;
		};
		// "wanted" covers the parts of the team and picks that learnsets depend on
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [wanted]);
	return loaded?.key === wanted ? loaded.learners : null;
};

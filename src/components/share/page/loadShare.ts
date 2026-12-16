import { cache } from 'react';
import { getShare } from '@/lib/shareStore';

//* one database read for the page and its metadata
export const loadShare = cache(getShare);

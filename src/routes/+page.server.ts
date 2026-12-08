import { formatBlogDate, getAllBlogPosts } from '#lib/blog';
import type { PageServerLoad } from './$types';

export const prerender = true;

export const load: PageServerLoad = () => {
	const posts = getAllBlogPosts().map((post) => ({
		slug: post.slug,
		title: post.title,
		excerpt: post.excerpt,
		date: post.date,
		formattedDate: formatBlogDate(post.date),
		targetKeyword: post.targetKeyword,
		readingTime: post.readingTime
	}));

	return {
		posts
	};
};

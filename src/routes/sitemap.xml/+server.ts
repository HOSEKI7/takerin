import { getAllBlogPosts } from '#lib/blog';

export const prerender = true;

const CORE_PAGE_LASTMOD = '2026-12-08';

export async function GET() {
	const posts = getAllBlogPosts();
	const latestBlogDate =
		posts
			.map((post) => post.date)
			.filter(Boolean)
			.sort()
			.at(-1) ?? CORE_PAGE_LASTMOD;

	const blogUrls = posts
		.map(
			(post) => `\t<url>
\t\t<loc>https://takerin.my.id/blog/${post.slug}</loc>
\t\t<lastmod>${post.date || CORE_PAGE_LASTMOD}</lastmod>
\t\t<changefreq>monthly</changefreq>
\t\t<priority>0.8</priority>
\t</url>`
		)
		.join('\n');

	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
\t<url>
\t\t<loc>https://takerin.my.id/</loc>
\t\t<lastmod>${CORE_PAGE_LASTMOD}</lastmod>
\t\t<changefreq>weekly</changefreq>
\t\t<priority>1.0</priority>
\t</url>
\t<url>
\t\t<loc>https://takerin.my.id/kalkulator</loc>
\t\t<lastmod>${CORE_PAGE_LASTMOD}</lastmod>
\t\t<changefreq>monthly</changefreq>
\t\t<priority>0.9</priority>
\t</url>
\t<url>
\t\t<loc>https://takerin.my.id/blog</loc>
\t\t<lastmod>${latestBlogDate}</lastmod>
\t\t<changefreq>weekly</changefreq>
\t\t<priority>0.9</priority>
\t</url>
\t<url>
\t\t<loc>https://takerin.my.id/tentang</loc>
\t\t<lastmod>${CORE_PAGE_LASTMOD}</lastmod>
\t\t<changefreq>monthly</changefreq>
\t\t<priority>0.8</priority>
\t</url>
${blogUrls}
\t<url>
\t\t<loc>https://takerin.my.id/privacy</loc>
\t\t<lastmod>${CORE_PAGE_LASTMOD}</lastmod>
\t\t<changefreq>yearly</changefreq>
\t\t<priority>0.4</priority>
\t</url>
\t<url>
\t\t<loc>https://takerin.my.id/terms</loc>
\t\t<lastmod>${CORE_PAGE_LASTMOD}</lastmod>
\t\t<changefreq>yearly</changefreq>
\t\t<priority>0.4</priority>
\t</url>
</urlset>`;

	return new Response(xml.trim(), {
		headers: {
			'Content-Type': 'application/xml; charset=utf-8',
			'Cache-Control': 'max-age=0, s-maxage=3600'
		}
	});
}

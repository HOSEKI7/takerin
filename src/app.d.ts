// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		interface Platform {
			env: Env;
			ctx: ExecutionContext;
			caches: CacheStorage;
			cf?: IncomingRequestCfProperties;
		}

		// interface Error {}
		interface Locals {
			user: {
				id: string;
				name: string;
				email: string;
				emailVerified: boolean;
				image?: string | null;
				role?: 'user' | 'admin';
				twoFactorEnabled?: boolean;
				onboardingCompleted?: boolean;
				createdAt: Date;
				updatedAt: Date;
			} | null;
			session: {
				id: string;
				userId: string;
				expiresAt: Date;
				token: string;
				createdAt: Date;
				updatedAt: Date;
				ipAddress?: string | null;
				userAgent?: string | null;
			} | null;
			activePeriod?: import('#lib/server/db/schema.js').MonthlyPeriod | null;
			periodTransitioned?: boolean;
		}
		// interface PageData {}
		// interface PageState {}
	}
}

export {};

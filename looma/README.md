## Looma video platform

This Next.js app is connected to the Supabase project at `ccfepvmgpcotcraclgrv.supabase.co`.

Apply database changes only from reviewed files in `supabase/migrations/`. Do not run the legacy `supabase/migration.sql` unchanged. The LOOMA video catalogue migration is additive and must be reviewed and applied manually in the Supabase SQL Editor; application code does not execute migrations.

The view-count implementation also requires manual review and application of `supabase/migrations/20261126120000_looma_video_views.sql`. It adds an aggregate count and private daily deduplication records; playback events count only after meaningful watch time. Do not expose the deduplication table to clients.

The creator dashboard at `/studio` requires manual review and application of `supabase/migrations/20261127130000_looma_creator_dashboard_analytics.sql`. Its authenticated, server-side analytics function scopes views, watch events, follows, likes, and comments to videos owned by the signed-in creator. The dashboard reads current data from Supabase; notifications are not yet connected, and monetization balances and payouts remain disabled. Subscriber trend data represents active follows only because unfollow events are not retained.

Published video listings are saved to Supabase and cached in the current browser so they remain visible after refresh if cloud saving is unavailable. The video file itself is streamed from Mux; the browser cache is local to that device.

## Environment configuration

Set these variables in the local `.env.local` file and in the deployment environment:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SERVICE_ROLE_KEY=
MUX_TOKEN_ID=
MUX_TOKEN_SECRET=
```

`SUPABASE_SERVICE_ROLE_KEY` is required by server-side video management and publishing routes. Keep it server-only: never prefix it with `NEXT_PUBLIC_`, expose it to client components, or commit its value. The Supabase URL and publishable key are used by browser-safe clients; the Mux credentials are used by server routes.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

<!-- spec: covers=worker/test/fakeD1.ts,worker/test/realD1.ts,worker/test/realEngine.test.ts -->
# The server's database tests on Cloudflare's engine

Most tests keep the server's database in memory with sql.js, because it is fast. sql.js accepts things that Cloudflare's D1 refuses, for example a query with more than 100 values, so a green test did not prove that the query works in production.

`npm run test:d1` runs the server's tests and the sync tests again on the engine Cloudflare gives for local work (Miniflare, part of wrangler), without an account or a network. It is part of `npm test` and takes about 10 seconds.

- The switch is `D1_ENGINE=real` in `worker/test/fakeD1.ts`; the tests themselves are the same. What only the real engine refuses is in `realEngine.test.ts`.
- The Worker's code still runs in Node, not in Cloudflare's runtime. `npm run build` checks its types against that runtime.
- Limits of the free plan, such as 50 queries per request, are not enforced locally. The tests count the queries instead.

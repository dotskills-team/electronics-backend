<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
## Dotskills . com

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).

## Database (MySQL 8)

The backend runs on **MySQL 8.0** through Prisma's `@prisma/adapter-mariadb` driver.

```sql
CREATE DATABASE dotskills_sass CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;
```

```bash
# .env
DATABASE_URL="mysql://root:PASSWORD@localhost:3306/dotskills_sass"

npm run prisma:migrate:deploy   # create all tables
npx prisma db seed              # super admin, roles, plans, demo company
```

Things to know:

- **Collation `utf8mb4_0900_as_ci`.** Text comparison and search ignore letter case ("abc" finds "ABC"),
  and every Bangla letter and sign stays distinct. Because of the case rule, codes such as SKUs, unit
  codes and emails are unique regardless of case ("abc" and "ABC" cannot both exist).
- **Every connection** is set to UTC (`time_zone = '+00:00'`), `ANSI_QUOTES` (the hand-written SQL quotes
  names with double quotes) and `READ COMMITTED`. See `src/prisma/mysql-adapter.ts`; seed and
  maintenance scripts use the same helper.
- **Rules MySQL can't express in the schema** (it has no partial indexes) are functional unique indexes
  at the end of the init migration: one OPEN cash-drawer session per cashier, one inventory row per
  product/variant/location, unique sale idempotency keys.
- Sale lines, sale payments and purchase-order lines have a `position` column, so they are always listed
  in the order they were entered.

## Performance at scale (tested with 10 lakh sales)

Production MySQL needs real settings — see `deploy/mysql/dotskills.cnf` (above all
`innodb_buffer_pool_size`; the installer default of 128 MB made reports 3-5x slower).

How the app stays fast as history grows:

- **Daily summary tables.** `sales_daily_summary` / `sales_daily_payment_summary` hold one row per
  branch per day, updated inside every sale and void transaction. Profit report, dashboard KPIs, branch
  performance and the sale-register totals read whole days from there (1 year = ~365 rows per branch),
  never the sales themselves. A partial first day is read from `sales`. Verified to equal the raw sales
  to the paisa on 10 lakh sales, including concurrent sales and voids.
- **`sales.cogsAmount`** stores each sale's cost when it is created, so no report joins the sale lines
  for cost.
- **Two connection pools.** Reports/dashboard/POS-insights use `ReportingPrismaService` (own pool,
  `REPORT_DB_CONNECTION_LIMIT`, each SELECT capped by `REPORT_QUERY_TIMEOUT_MS`). Selling, login and
  everything else use the main pool — a heavy report can't make a cashier wait.
- **Text protocol** (`DB_TEXT_PROTOCOL`): with prepared statements MySQL planned date-range queries
  without seeing the values and scanned the whole company (3.9 s vs 3 ms).
- **Lists never load everything.** Customers, customer/supplier payment histories are paginated;
  the POS uses a server-side customer search. Sale history counts stop at 10,000 ("10,000+").
- **CSV exports** page with a cursor (keyset), not OFFSET.
- **Deadlocks** (MySQL takes shared locks for foreign-key checks) are retried by `runTransaction()`
  in `src/prisma/transaction-retry.ts`; business transactions get a 30 s timeout.
- Top products (dashboard) must group every sale line of the range; it has a 5 s budget and a 10-minute
  cache. Over a very long range on a very large history the dashboard shows everything else and says
  the range is too large for that one panel.

## Electronics demo company (database seed)

`npx prisma db seed` also creates a complete **Electronics company** — owner login, roles, a complimentary
subscription and a full set of business data (15 units, 3 locations, 13 products with warranty, 7 purchase orders,
28 stock transfers, 16 sales, returns, payments, ledgers, a cash-drawer session). It is safe to run repeatedly:
if the company already exists the seed does nothing.

| | |
|---|---|
| Company | ElectroHub Electronics Ltd (`ELECTROHUB-01`) |
| Owner email | `electronics@dotskills.com` |
| Owner password (dev default) | `Electro@2026` |

Environment variables

| Variable | Meaning |
|---|---|
| `SEED_ELECTRONICS_COMPANY` | `true` / `false`. Default: **true** outside production, **false** in production (must be opted into). |
| `ELECTRONICS_OWNER_EMAIL` | Owner login. Default `electronics@dotskills.com`. |
| `ELECTRONICS_OWNER_PASSWORD` | Owner password. **Required in production**; min 12 chars with upper, lower, digit and symbol. |
| `ELECTRONICS_COMPANY_NAME` | Default `ElectroHub Electronics Ltd`. |

Commands

```bash
npx prisma db seed                    # everything (super admin, roles, plans, ... + Electronics company)
npm run db:seed-electronics           # only the Electronics company (needs the main seed to have run once)
npm run db:export-electronics-seed    # re-create the data file from a company in the database
```

How it stays safe
- The whole company is written in **one transaction** and finishes with an integrity check (stock = sum of its
  movements, customer/supplier balances = their ledgers, every sale's payments = its total, nothing negative).
  If anything is off, nothing is committed.
- Every date is moved so the newest record lands just before the moment of seeding (the dashboard is never empty).
- Ids are derived deterministically, so the same seed always produces the same ids.
- The data lives in `prisma/seeds/data/electronics-company.json`; it is a cleaned export of a real company
  (developer test entries removed). Run `npm run db:export-electronics-seed` to refresh it
  (`SOURCE_COMPANY_CODE=...` picks the company to export).

## One-company edition (`SINGLE_COMPANY_MODE`)

For an installation sold once to a single company instead of run as a multi-company SaaS, set
`SINGLE_COMPANY_MODE=true` in the backend environment. Nothing is removed — set it back to `false`
(or remove it) to return to normal SaaS behaviour.

When ON:
- the subscription check never blocks the company (no plan, payment, trial or expiry is needed);
- a new company starts **LIVE** immediately, and the setup checklist counts the subscription step as done;
- only ONE tenant and ONE company can be created (`403` for a second one);
- the web app hides the "Subscription & Billing" menu (it reads `GET /api/v1/config/public` at runtime,
  so the frontend does not need to be rebuilt to change the mode).

The platform (super admin) panel stays available for support.

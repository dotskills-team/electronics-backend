/**
 * "Single company" mode — for an installation that is sold once to ONE company
 * instead of being run as a multi-company SaaS.
 *
 * It is a switch, not a rewrite: nothing is removed, so turning it off restores
 * the normal multi-company behaviour exactly. When ON:
 *  - the subscription check never blocks (no plan, payment or expiry is needed);
 *  - the setup checklist counts the subscription step as done;
 *  - a second tenant / company cannot be created;
 *  - the web app hides the subscription & billing screens (it reads
 *    `GET /config/public`).
 *
 * Enable with  SINGLE_COMPANY_MODE=true  in the backend's environment.
 */
export function isSingleCompanyMode(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env.SINGLE_COMPANY_MODE?.trim().toLowerCase() === 'true';
}

export const SINGLE_COMPANY_LIMIT_MESSAGE =
  'This installation is licensed for a single company — creating another one is disabled (SINGLE_COMPANY_MODE).';

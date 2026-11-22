import { isSingleCompanyMode } from './single-company-mode';

describe('isSingleCompanyMode', () => {
  it.each([
    [{}, false],
    [{ SINGLE_COMPANY_MODE: '' }, false],
    [{ SINGLE_COMPANY_MODE: 'false' }, false],
    [{ SINGLE_COMPANY_MODE: '0' }, false],
    [{ SINGLE_COMPANY_MODE: 'yes' }, false],
    [{ SINGLE_COMPANY_MODE: 'true' }, true],
    [{ SINGLE_COMPANY_MODE: 'TRUE' }, true],
    [{ SINGLE_COMPANY_MODE: ' true ' }, true],
  ])('%j -> %s', (env, expected) => {
    expect(isSingleCompanyMode(env as NodeJS.ProcessEnv)).toBe(expected);
  });

  it('is OFF by default, so existing multi-company installations are unaffected', () => {
    expect(isSingleCompanyMode({} as NodeJS.ProcessEnv)).toBe(false);
  });
});

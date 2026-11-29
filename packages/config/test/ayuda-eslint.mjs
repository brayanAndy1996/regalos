import { RuleTester } from '@typescript-eslint/rule-tester';
import { afterAll, describe, it } from 'vitest';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

/** RuleTester con el parser de TypeScript, sin información de tipos (igual que el lint real). */
export function nuevoProbador() {
  return new RuleTester({ languageOptions: { ecmaVersion: 2024, sourceType: 'module' } });
}

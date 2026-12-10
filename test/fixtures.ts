/** Bad fixtures declare how many findings the check must report: `nervo-expect: N`. */
export function expectedCount(text: string): number | undefined {
  const m = /nervo-expect:\s*(\d+)/.exec(text);
  return m ? Number(m[1]) : undefined;
}

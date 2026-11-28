/**
 * `scripts/reconcile-account-resources.mjs` 的类型声明。
 *
 * 存在的唯一理由：`functions/_lib/accountResources.test.ts` 要 import 它来做对账断言，
 * 而 `tsc -p functions` 没开 `allowJs`。脚本本体是纯 JS，这里只描述对外的四个导出。
 */

export interface ReconcileSample {
  kind: '缺行' | '不一致' | '多余' | string;
  key: string;
  detail: string;
}

export interface ReconcileResult {
  /** 旧表 `mother_group_accounts` 的原始行数。 */
  oldRows: number;
  /** 旧表投影（应有的一份）行数。 */
  projectionRows: number;
  /** 新表 `account_resources` 行数。 */
  shadowRows: number;
  /** 新表 `account_resource_state` 行数。 */
  stateRows: number;
  missing: number;
  mismatched: number;
  extra: number;
  stateMissing: number;
  dropsRows: number;
  /** = missing + mismatched + extra。0 才算一致。 */
  diff: number;
  samples: ReconcileSample[];
}

export declare const SUMMARY_SQL: string;
export declare const DIFF_SQL: string;

export declare function reconcile(db: {
  prepare(sql: string): {
    get(): Record<string, unknown> | undefined;
    all(): Record<string, unknown>[];
  };
}): ReconcileResult;

export declare function formatReport(result: ReconcileResult, source?: string): string;

export declare function main(argv: string[]): number;

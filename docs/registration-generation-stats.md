# 注册与成功生成统计

供 #33 服务端在确认单管理员权限后直接调用。调用方提供权限校验和请求边界。正常调用使用 `await getRegistrationGenerationStats()`。

## 调用契约

```ts
import {
  getRegistrationGenerationStats,
  type StatsOptions,
  type StatsResult,
} from '@/lib/registration-generation-stats'

const result: StatsResult = await getRegistrationGenerationStats()
```

函数签名为 `getRegistrationGenerationStats(options?: StatsOptions): Promise<StatsResult>`。`StatsOptions` 含以下可选字段，由可信服务端构造。

| 参数 | 默认值 | 含义 |
| --- | --- | --- |
| `asOf?: Date` | 调用开始时的服务端时间 | 固定窗口和新增用户的参考时间。仅用于确定性测试和窗口定位，无历史快照回放能力。 |
| `knownGaps?: readonly KnownGap[]` | `[]` | 基于书面证据或合成测试指定的缺口。`KnownGap` 包含 `startDate`、`endDateExclusive`，均为写入地的本地 `YYYY-MM-DD`。起日包含、止日排除，重叠取并集。 |

`ok` 结果含 `asOf`、`timeZone`、`utcOffset`、`coverage`、`currentRegisteredUsers`、`last7Days` 和 `last30Days`。两个窗口各含 `startAt`、`endAtExclusive`、升序 `days` 和 `summary`。日点也含两端边界，以及本地 `date` 和 `isPartial`。日点与窗口汇总均含 `status` 和 `metrics`。

| 字段 | 类型及单位 | 口径 |
| --- | --- | --- |
| `currentRegisteredUsers` | `number`，账号 | 查询快照中所有仍存 `User` 行，独立于窗口。 |
| `newUsers` | `number`，账号 | 仍存且 `User.createdAt` 落在相应范围的账号。 |
| `successfulGenerations` | `number`，次 | 按 `DailyUsage.date` 读取已提交记账并求和 `DailyUsage.count`。 |
| `generatingUsers` | `number`，账号 | 在该日或整段内累计成功次数大于 0 的不同账号。窗口单独去重。 |
| `generationsPerGeneratingUser` | `number \| null`，次/实际生成账号 | 同范围成功次数除以同范围实际生成用户数，保留非整数。`null` 表示分母为 0、无样本。 |

| 层级 | 状态 | 处理 |
| --- | --- | --- |
| 顶层 | `ok` | 可以消费日点、汇总及当前存量。`coverage: 'unverified'` 表示历史覆盖未经验证。 |
| 顶层 | `query_failed` | 本次统计不可用。响应仅含状态，调用方可显示统计暂不可用。 |
| 顶层 | `invalid_input` | 时刻或缺口无效，查询未发起。核对服务端选项。 |
| 日点或汇总 | `observed` | 返回保留台账的聚合。空桶的三个计数为 `0`，人均为 `null`。 |
| 日点或汇总 | `historical_gap` | 相应日或窗口与明确的历史缺口相交，整个 `metrics` 为 `null`。未受影响的日、窗口和当前存量仍返回。 |

## 时间与历史留存

- 统计进程须和生成写入进程采用相同的时区规则。`timeZone` 报告运行时解析的时区，`utcOffset` 为截至时刻的 `±HH:MM`。无法取得时区名称时，`timeZone` 使用 `UTC±HH:MM`，只代表截至时刻的偏移。
- 每个自然日从本地午夜起算，区间左闭右开。边界和 `asOf` 以带 `Z` 的 ISO 8601 瞬间返回。两个窗口均含今天，窗口右界为明日午夜，今天的 `isPartial` 为 `true`。夏令时切换可能使一天短于或长于 24 小时。
- 今日新增截止于 `asOf`，恰在此刻创建的账号排除。生成计数以同一查询快照内已提交的桶为准。跨午夜保存归入请求之前确定的桶，已提交计数可晚于 `asOf` 被该次快照看到，台账没有逐次完成时间。
- 删图保留用量记账。注销删除账号和相应用量，可能使历史注册或生成指标减少。空桶、首条记录日期及可能注销均不足以证明历史覆盖范围。仅用可定位的证据配置缺口，历史时区不一致也可按可定位缺口标记。
- 结果仅含汇总及其时间和状态元数据。统计在调用时执行，故障只返回统计状态，无底层诊断信息。

## 合成示例

测试进程使用 `Asia/Shanghai`。甲 12 月 10 日注册并成功生成 2 次，16 日再成功 1 次。乙 11 月 17 日注册，12 月 16 日成功 1 次。丙 12 月 16 日上午注册，成功次数为 0。丁 11 月 16 日注册，窗口内没有成功。四个账号均仍存。

```ts
const result = await getRegistrationGenerationStats({
  asOf: new Date('2026-12-16T04:00:00.000Z'),
})
```

返回 `ok`，`currentRegisteredUsers: 4`，`coverage: 'unverified'`，`timeZone: 'Asia/Shanghai'`，`utcOffset: '+08:00'`。7 天和 30 天起点分别为 `2026-12-09T16:00:00.000Z` 和 `2026-11-16T16:00:00.000Z`，共同右界为 `2026-12-16T16:00:00.000Z`。完整返回含 7 和 30 个日点，以下为指标投影。

| 范围 | `newUsers` | `successfulGenerations` | `generatingUsers` | `generationsPerGeneratingUser` |
| --- | ---: | ---: | ---: | ---: |
| 12 月 10 日 | 1 | 2 | 1 | 2 |
| 12 月 11 日 | 0 | 0 | 0 | `null` |
| 12 月 16 日，今日未完 | 1 | 2 | 2 | 1 |
| 近 7 天 | 2 | 4 | 2 | 2 |
| 近 30 天 | 3 | 4 | 2 | 2 |

若配置 `knownGaps: [{ startDate: '2026-11-18', endDateExclusive: '2026-11-19' }]`，仅 11 月 18 日与 30 天汇总为 `{ status: 'historical_gap', metrics: null }`。查询拒绝时返回 `{ status: 'query_failed' }`。

## 本地合成测试

在无真实配置和环境文件的隔离检出中，从仓库根目录以现有 Jest 入口运行。

```bash
for zone in Asia/Shanghai UTC America/New_York; do
  TZ="$zone" timeout 90 npm test -- --runInBand --ci --runTestsByPath \
    __tests__/lib/registration-generation-stats.test.ts || exit
done
```

默认模拟 Prisma，纽约进程另外断言春秋夏令时日界。可在一次性本地 PostgreSQL 合成环境中设置 `REGISTRATION_STATS_LOCAL_PG=1` 启用实际查询用例。该环境只在仓库上一级 `.p` 目录的 Unix socket 上监听 `55434`，数据库和角色均为 `registration_fixture`。用例在单个事务内创建自动清理的临时表和合成数据，并将数据库会话时区设为 `Pacific/Honolulu`。

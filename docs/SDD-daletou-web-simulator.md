# 大乐透网页版模拟器 SDD

版本: v0.2 草案  
日期: 2026-05-09  
项目基础: 当前 `daletou-service` 后端项目

## 1. 背景与目标

当前项目已经具备超级大乐透真实开奖数据同步、SQLite 持久化、最新开奖查询、历史开奖分页查询和按期号查询能力。本次需求是在现有项目基础上扩展为一个可部署的大乐透网页版模拟器。

核心目标:

- 用户可以在网页端手动选号，前区 5 个号码，后区 2 个号码。
- 用户拥有虚拟积分账户，初始积分为 100。
- 用户可以使用虚拟积分进行模拟投注，1 积分代表 1 元人民币的虚拟价值。
- 模拟投注后不立即判奖，需要等待真实大乐透开奖数据同步后再结算。
- 系统基于已同步的真实大乐透开奖数据判断是否中奖，并按真实大乐透奖级奖金规则发放中奖积分。
- 用户可以选择一段历史时间范围，查看所选号码在该范围内的中奖情况和中奖概率。
- 保持部署简单，优先复用当前 Node.js + TypeScript + Fastify + SQLite 架构。

本系统仅用于模拟、学习和数据分析。页面中的“投注”“积分”“中奖积分”均为虚拟概念，不提供购彩、支付、提现、兑奖或任何实际交易能力。

## 2. 现有系统概览

### 2.1 技术栈

- Runtime: Node.js >= 22
- Language: TypeScript
- Web Framework: Fastify
- Database: SQLite, 使用 `node:sqlite`
- Data Source: 中国体彩网公开接口
- Scheduler: `node-cron`
- Deploy: Docker 或 ECS 常驻服务

### 2.2 已有能力

已有 HTTP API:

- `GET /health`
- `GET /api/v1/dlt/latest`
- `GET /api/v1/dlt/history?limit=20&offset=0`
- `GET /api/v1/dlt/issues/:issue`
- `POST /api/v1/dlt/sync/latest`
- `POST /api/v1/dlt/sync/history?pages=1&pageSize=30`

已有数据模型 `LotteryDraw`:

- 期号
- 开奖日期/时间
- 完整开奖号码
- 前区号码
- 后区号码
- 销售额、奖池、奖级列表
- 官方原始响应
- 同步时间

## 3. 需求范围

### 3.1 MVP 范围

1. 网页首页展示模拟器。
2. 支持用户手动选择一注号码:
   - 前区: 从 01-35 中选择 5 个，不重复。
   - 后区: 从 01-12 中选择 2 个，不重复。
3. 支持随机选号:
   - 一键机选一注。
   - 清空当前选择。
4. 支持正式模拟投注:
   - 投注前展示最新期号、开奖日期、开奖号码和下一期开奖日。
   - 投注成功后立即扣除虚拟积分。
   - 投注记录进入待开奖状态。
   - 等真实开奖数据同步后展示命中前区数量、命中后区数量、奖级和中奖积分。
5. 支持历史区间回测:
   - 用户选择开始日期和结束日期。
   - 系统查询该区间内所有真实开奖记录。
   - 对同一注号码逐期判奖。
   - 返回总期数、中奖期数、未中奖期数、中奖概率、各奖级命中次数。
6. 展示近期开奖列表，辅助用户理解数据更新时间。
7. 保留现有同步 API 和定时同步机制。
8. 新增虚拟账户积分:
   - 首次进入系统创建虚拟账户。
   - 初始积分为 100。
   - 1 积分代表 1 元人民币的虚拟价值。
   - 积分只能在系统内模拟使用，不能充值、提现或转账。
9. 新增正式模拟投注:
   - 每注基本投注消耗 2 积分，与真实大乐透基本投注每注 2 元保持一致。
   - 投注成功后立即扣除积分。
   - 投注记录进入 `待开奖` 状态。
   - 等目标开奖日真实开奖数据同步后，系统自动结算中奖结果和中奖积分。
   - 结算完成后更新账户积分。
10. 新增投注记录:
   - 用户可以查看待开奖、已中奖、未中奖、结算失败等记录。
   - 每条记录展示投注号码、消耗积分、目标开奖日、期号、开奖结果、奖级、中奖积分和结算时间。

### 3.2 暂不纳入 MVP

- 真实用户注册登录。
- 真实充值、提现、支付、转账、兑奖。
- 多注号码批量投注。
- 复式、胆拖、追加投注。
- 真实资金收益、投入产出比、税费或兑奖流程。
- 真实购彩入口、支付、订单。
- 管理后台。

这些能力可作为后续迭代。

## 4. 虚拟积分与投注规则

### 4.1 虚拟账户

MVP 使用单一匿名虚拟账户，不做注册登录。系统首次启动或用户首次进入页面时，确保存在默认账户。

默认账户规则:

- 初始积分: 100。
- 积分单位: `point`。
- 虚拟价值: 1 积分代表 1 元人民币。
- 积分用途: 仅用于本系统内模拟投注和中奖积分结算。
- 不支持真实充值、提现、支付、转账或兑奖。

账户核心字段:

```ts
interface VirtualAccount {
  id: string;
  displayName: string;
  balancePoints: number;
  initialPoints: number;
  createdAt: string;
  updatedAt: string;
}
```

默认账户建议:

```text
id = "default"
displayName = "模拟账户"
balancePoints = 100
initialPoints = 100
```

### 4.2 投注成本

MVP 只支持大乐透基本投注，不支持追加、复式、胆拖。

投注成本:

```text
每注基本投注 = 2 积分
```

含义:

- 与真实大乐透基本投注每注 2 元保持一致。
- 用户选择一组前区 5 个号码和后区 2 个号码，即为 1 注。
- 投注时账户积分必须大于或等于 2。
- 投注成功后立即扣除 2 积分。

### 4.3 投注状态

投注后不立即判奖。系统需要等待真实大乐透开奖数据同步后再结算。

投注状态:

| 状态 | 含义 |
| --- | --- |
| `pending` | 已扣积分，等待目标期期开奖 |
| `settled_win` | 已开奖并中奖，中奖积分已入账 |
| `settled_lose` | 已开奖但未中奖 |
| `settlement_failed` | 找到开奖数据但结算异常，需要后续重试 |
| `cancelled` | 预留状态，MVP 不提供用户取消 |

MVP 不允许投注后撤销。原因是投注成功后已经模拟进入真实开奖等待流程。

### 4.4 投注目标期

投注必须绑定一个待开奖期号或至少绑定一个目标开奖日。

推荐 MVP 方案:

- 前端展示“下一期开奖日”。
- 后端根据当前时间推断下一期开奖日。
- 投注记录保存 `targetDrawDate`。
- 如果数据源能稳定提供下一期期号，则同时保存 `targetIssue`。
- 结算时优先按 `targetIssue` 匹配开奖数据；没有 `targetIssue` 时按 `targetDrawDate` 匹配。

大乐透通常在每周一、三、六开奖。MVP 可按这个规律推断下一期开奖日。

待确认: 是否要从官方接口读取下一期期号/开奖日；如果官方最新接口没有稳定提供，则先用本地规则推断。

### 4.5 结算触发

结算触发时机:

1. 定时同步任务同步到新一期真实开奖后，自动扫描待开奖投注。
2. 手动调用同步接口后，也自动扫描待开奖投注。
3. 可增加手动结算接口，便于运维或本地测试。

结算流程:

1. 查询所有 `pending` 投注。
2. 对每条投注查找对应真实开奖数据。
3. 如果未找到开奖数据，保持 `pending`。
4. 如果找到开奖数据，计算前区/后区命中数量。
5. 根据命中数量得到奖级。
6. 根据奖级和官方开奖奖金数据计算中奖积分。
7. 如果中奖积分大于 0，增加到账户积分。
8. 更新投注状态、奖级、命中数、中奖积分、结算时间。

### 4.6 中奖积分

中奖积分应尽量与真实大乐透基本投注奖金一致。

积分折算:

```text
中奖积分 = 税前中奖金额，按 1 元 = 1 积分折算
```

MVP 不计算税费。

固定奖级建议按当前真实大乐透固定奖金结算。自第 26014 期起，超级大乐透由原 9 个奖级调整为 7 个奖级，一、二等奖为浮动奖，三至七等奖为固定奖。

| 奖级 | 奖池低于 8 亿元 | 奖池高于或等于 8 亿元 |
| --- | ---: | ---: |
| 三等奖 | 5,000 积分 | 6,666 积分 |
| 四等奖 | 300 积分 | 380 积分 |
| 五等奖 | 150 积分 | 200 积分 |
| 六等奖 | 15 积分 | 18 积分 |
| 七等奖 | 5 积分 | 7 积分 |

浮动奖级:

| 奖级 | 结算方式 |
| --- | --- |
| 一等奖 | 优先使用官方开奖数据中对应奖级的 `stakeAmount` |
| 二等奖 | 优先使用官方开奖数据中对应奖级的 `stakeAmount` |

如果官方开奖数据缺少浮动奖级金额:

- 可以将该投注标记为 `settlement_failed`。
- 或返回奖级但中奖积分为 0，并提示“缺少官方奖金数据”。

MVP 建议: 标记 `settlement_failed`，避免错误更新账户积分。

### 4.7 账户积分流水

所有积分变化必须记录流水，便于页面展示和排查。

流水类型:

| 类型 | 含义 |
| --- | --- |
| `initial_grant` | 初始发放 100 积分 |
| `bet_cost` | 投注扣除积分 |
| `prize_credit` | 中奖积分入账 |
| `settlement_adjustment` | 预留人工修正，MVP 不开放 |

流水核心字段:

```ts
interface PointTransaction {
  id: string;
  accountId: string;
  betId: string | null;
  type: string;
  points: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
}
```

积分扣减使用负数，积分增加使用正数。

## 5. 大乐透判奖规则

### 5.1 基础号码规则

- 前区从 01-35 选择 5 个号码。
- 后区从 01-12 选择 2 个号码。
- 用户号码和开奖号码分别计算:
  - `frontHitCount`: 前区命中数量，范围 0-5。
  - `backHitCount`: 后区命中数量，范围 0-2。

### 5.2 奖级映射

MVP 按当前大乐透基本投注奖级判断，不考虑追加。当前规则为 7 个奖级，一、二等奖为浮动奖，三至七等奖为固定奖。中奖条件仍覆盖 13 种命中组合。

| 奖级 | 前区命中 | 后区命中 |
| --- | ---: | ---: |
| 一等奖 | 5 | 2 |
| 二等奖 | 5 | 1 |
| 三等奖 | 5 | 0 |
| 三等奖 | 4 | 2 |
| 四等奖 | 4 | 1 |
| 五等奖 | 4 | 0 |
| 五等奖 | 3 | 2 |
| 六等奖 | 3 | 1 |
| 六等奖 | 2 | 2 |
| 七等奖 | 3 | 0 |
| 七等奖 | 2 | 1 |
| 七等奖 | 1 | 2 |
| 七等奖 | 0 | 2 |
| 未中奖 | 其他 | 其他 |

MVP 需要展示奖级和中奖积分。固定奖级使用固定奖金，浮动奖级使用官方开奖数据中对应奖级金额。

## 6. 概率口径

“查看一段时间内的中奖概率”建议拆成两个口径，MVP 默认采用历史回测概率。

### 6.1 历史回测概率

含义: 用户选择一注号码和一个日期范围，系统用该号码逐期匹配该范围内真实开奖记录。

计算:

```text
中奖概率 = 中奖期数 / 区间总期数
```

其中中奖期数指命中七等奖及以上的期数。

示例返回:

- 区间总期数: 120
- 中奖期数: 8
- 中奖概率: 6.67%
- 一等奖: 0
- 二等奖: 0
- 七等奖: 6

### 6.2 理论中奖概率

含义: 根据组合数学计算一注号码在任意一期中命中各奖级的理论概率。

理论总组合数:

```text
C(35, 5) * C(12, 2) = 21,425,712
```

MVP 可以展示总理论中奖概率，也可以只作为帮助说明。若要实现完整理论概率表，可在服务层增加组合数计算。

待确认: 页面上是否需要同时展示“历史回测概率”和“理论概率”。

## 7. 用户体验设计

UI 风格定为简洁明了。页面应像一个轻量数据工具，而不是营销页或游戏页。用户进入页面后应能立刻看到最新开奖、完成选号、查看结果，不需要阅读复杂说明。

### 7.1 视觉原则

- 信息优先: 号码、期号、日期、命中数量、中奖结果和概率是页面主角。
- 层级清楚: 每个区域只承载一个核心任务，避免在同一块区域混放过多说明。
- 装饰克制: 不使用大面积渐变、复杂背景、夸张动效或彩票广告风格视觉。
- 色彩直观:
  - 前区号码使用红色系强调。
  - 后区号码使用蓝色系强调。
  - 成功/中奖使用绿色状态。
  - 未中奖、禁用和辅助说明使用中性色。
- 留白适中: 页面要清爽，但不能牺牲信息密度；桌面端应减少无意义的大块空白。
- 操作明确: 主要按钮数量控制在少数几个，例如“机选一注”“清空”“查看最新结果”“开始回测”。
- 文案简短: 页面只保留必要提示，不写长段功能介绍。
- 移动端优先保证可点按: 号码按钮尺寸稳定，避免过小或换行后拥挤。

### 7.2 布局原则

桌面端建议使用双栏布局:

- 左侧为选号和投注区，是用户主要操作面板。
- 右侧为账户积分、下一期开奖、投注状态和结算结果，是反馈面板。
- 下方为投注记录、近期开奖列表和历史回测，占据整行或分区展示。

移动端改为单列布局:

- 账户积分
- 最新开奖状态
- 选号区
- 投注按钮
- 待开奖投注
- 已结算投注
- 历史回测
- 近期开奖列表

页面不做独立 landing hero。首屏即模拟器本体。

### 7.3 组件风格

- 号码按钮:
  - 使用大圆形按钮，风格参考用户提供的选号截图。
  - 固定宽高，防止选中态造成布局跳动。
  - 前区已选状态使用实心红色。
  - 后区已选状态使用实心蓝色。
  - 未选状态使用白底、浅灰边框、深色数字。
  - 命中号码可用描边或小标记区分，但不要让颜色含义混乱。
- 操作按钮:
  - 主按钮用于“投注 2 积分”。
  - 次按钮用于“机选一注”“清空”。
  - 禁用态清晰可见。
- 数据卡片:
  - 可用于展示最新结果、回测摘要、奖级分布。
  - 卡片边框和阴影要轻，不做重装饰。
  - 不在卡片中再嵌套卡片。
- 表格/列表:
  - 近期开奖列表保持紧凑。
  - 号码用固定宽度标签显示，方便横向扫读。
  - 移动端可改为分行列表。
- 日期输入:
  - 使用原生日期输入或简洁输入框。
  - 默认填充最近 1 年范围。

### 7.4 页面结构

建议单页应用或服务端静态页面，首屏直接是可用模拟器。

页面主要区域:

1. 顶部状态区:
   - 当前账户积分
   - 服务状态
   - 最新期号
   - 最新开奖时间
   - 下一期开奖日
   - 数据来源说明
2. 选号区:
   - 前区号码按钮 01-35
   - 后区号码按钮 01-12
   - 已选号码展示
   - 机选一注、清空按钮
   - 投注成本提示: 每注 2 积分
   - 投注按钮: “投注 2 积分”
3. 投注反馈区:
   - 投注成功提示
   - 当前积分余额
   - 待开奖期号/开奖日
   - “等待真实开奖同步后结算”的状态说明
4. 投注记录区:
   - 待开奖投注
   - 已中奖投注
   - 未中奖投注
   - 结算失败投注
5. 最新开奖区:
   - 最新开奖号码
   - 最新开奖奖级奖金数据
6. 历史区间回测区:
   - 开始日期
   - 结束日期
   - 回测按钮
   - 总期数、中奖期数、中奖概率、奖级分布
7. 历史开奖列表:
   - 最近 20 期开奖记录

### 7.5 交互规则

- 前区未满 5 个时可以继续选择；已满 5 个时点击未选号码无效或提示。
- 后区未满 2 个时可以继续选择；已满 2 个时点击未选号码无效或提示。
- 点击已选号码可取消选择。
- 投注按钮在号码完整且账户积分大于或等于 2 时可用。
- 投注成功后立即扣除 2 积分，并清空或保留当前号码由 UI 决定。
- 投注成功后显示 `待开奖` 状态，不立即显示中奖结果。
- 待开奖投注在真实开奖同步前不可结算。
- 同步到目标开奖数据后，系统自动结算，并更新中奖积分和账户积分。
- 回测按钮在号码完整且日期范围有效后可用。
- 日期范围内没有开奖数据时，提示用户先同步更多历史数据。
- 请求中显示轻量 loading 状态，不遮挡整个页面。
- 错误提示出现在相关区域内，例如回测失败只影响回测面板。
- 最新期开奖为空时，提示“暂无本地数据，正在尝试同步最新开奖”。
- 账户积分不足时，投注按钮禁用，并提示“积分不足，无法投注”。

## 8. 后端设计

### 8.1 新增类型

建议新增 `src/services/dlt-simulator-service.ts`、`src/services/bet-service.ts` 和 `src/services/point-account-service.ts`。判奖逻辑、投注生命周期和账户积分流水分开管理，避免后续结算逻辑混在开奖同步服务中。

核心类型:

```ts
interface DltTicket {
  frontNumbers: string[];
  backNumbers: string[];
}

interface DltPrizeResult {
  prizeLevel: string | null;
  frontHitCount: number;
  backHitCount: number;
  isWinning: boolean;
}

interface DltBacktestSummary {
  totalDraws: number;
  winningDraws: number;
  losingDraws: number;
  winRate: number;
  prizeLevelCounts: Record<string, number>;
}

type BetStatus =
  | 'pending'
  | 'settled_win'
  | 'settled_lose'
  | 'settlement_failed'
  | 'cancelled';

interface DltBet {
  id: string;
  accountId: string;
  frontNumbers: string[];
  backNumbers: string[];
  costPoints: number;
  status: BetStatus;
  targetIssue: string | null;
  targetDrawDate: string;
  settledIssue: string | null;
  frontHitCount: number | null;
  backHitCount: number | null;
  prizeLevel: string | null;
  prizePoints: number;
  errorMessage: string | null;
  createdAt: string;
  settledAt: string | null;
}
```

### 8.2 新增 API

#### `GET /api/v1/account`

功能: 获取默认虚拟账户信息和当前积分。

响应:

```json
{
  "data": {
    "id": "default",
    "displayName": "模拟账户",
    "balancePoints": 98,
    "initialPoints": 100
  }
}
```

#### `GET /api/v1/account/transactions?limit=20&offset=0`

功能: 查询账户积分流水。

#### `POST /api/v1/dlt/bets`

功能: 创建一笔模拟投注。投注成功后立即扣除 2 积分，投注状态为 `pending`。

请求:

```json
{
  "frontNumbers": ["01", "02", "03", "04", "05"],
  "backNumbers": ["01", "02"]
}
```

响应:

```json
{
  "data": {
    "account": {
      "id": "default",
      "balancePoints": 98
    },
    "bet": {
      "id": "bet_001",
      "frontNumbers": ["01", "02", "03", "04", "05"],
      "backNumbers": ["01", "02"],
      "costPoints": 2,
      "status": "pending",
      "targetIssue": null,
      "targetDrawDate": "2026-05-11"
    }
  }
}
```

错误:

- 账户积分不足时返回 `400`。
- 号码不完整、越界或重复时返回 `400`。

#### `GET /api/v1/dlt/bets?status=pending&limit=20&offset=0`

功能: 查询投注记录。`status` 可选，不传则返回全部。

#### `GET /api/v1/dlt/bets/:id`

功能: 查询单条投注记录。

#### `POST /api/v1/dlt/bets/settle`

功能: 手动触发待开奖投注结算。主要用于测试、运维和补偿。

响应:

```json
{
  "data": {
    "checkedCount": 3,
    "settledCount": 1,
    "pendingCount": 2,
    "failedCount": 0
  }
}
```

#### `POST /api/v1/dlt/simulate/latest`

功能: 使用用户号码对最新一期真实开奖即时判奖。

说明:

- 该接口保留为“试玩/预览”能力。
- 不扣积分。
- 不创建投注记录。
- 不影响账户余额。
- UI 中应弱化该功能，正式流程以“投注并等待开奖”为主。

#### `POST /api/v1/dlt/simulate/backtest`

功能: 使用用户号码在指定日期范围内按真实历史开奖回测。

请求:

```json
{
  "frontNumbers": ["01", "02", "03", "04", "05"],
  "backNumbers": ["01", "02"],
  "startDate": "2025-01-01",
  "endDate": "2025-12-31"
}
```

响应:

```json
{
  "data": {
    "summary": {
      "totalDraws": 120,
      "winningDraws": 8,
      "losingDraws": 112,
      "winRate": 0.0667,
      "prizeLevelCounts": {
        "一等奖": 0,
        "二等奖": 0,
        "七等奖": 6
      }
    },
    "matches": [
      {
        "issue": "25001",
        "drawDate": "2025-01-01",
        "frontHitCount": 1,
        "backHitCount": 1,
        "prizeLevel": "七等奖",
        "isWinning": true
      }
    ]
  }
}
```

#### `GET /api/v1/dlt/history/range?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD`

功能: 按日期范围查询开奖记录，供回测服务或前端展示使用。

待定: 该接口可以作为内部 repository 方法，不一定暴露给前端。

### 8.3 数据库设计

#### `virtual_accounts`

```sql
CREATE TABLE IF NOT EXISTS virtual_accounts (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  balance_points INTEGER NOT NULL,
  initial_points INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

#### `point_transactions`

```sql
CREATE TABLE IF NOT EXISTS point_transactions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  bet_id TEXT,
  type TEXT NOT NULL,
  points INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL
);
```

#### `dlt_bets`

```sql
CREATE TABLE IF NOT EXISTS dlt_bets (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  front_numbers TEXT NOT NULL,
  back_numbers TEXT NOT NULL,
  cost_points INTEGER NOT NULL,
  status TEXT NOT NULL,
  target_issue TEXT,
  target_draw_date TEXT NOT NULL,
  settled_issue TEXT,
  front_hit_count INTEGER,
  back_hit_count INTEGER,
  prize_level TEXT,
  prize_points INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TEXT NOT NULL,
  settled_at TEXT
);
```

建议索引:

```sql
CREATE INDEX IF NOT EXISTS idx_dlt_bets_status
ON dlt_bets(status, target_draw_date);

CREATE INDEX IF NOT EXISTS idx_point_transactions_account
ON point_transactions(account_id, created_at DESC);
```

### 8.4 Repository 扩展

新增方法:

```ts
listByDateRange(startDate: string, endDate: string): LotteryDraw[]
```

SQL:

```sql
SELECT *
FROM lottery_draws
WHERE draw_date >= ? AND draw_date <= ?
ORDER BY draw_date ASC, issue ASC
```

新增投注相关 Repository:

- `VirtualAccountRepository`
- `PointTransactionRepository`
- `DltBetRepository`

### 8.5 输入校验

校验规则:

- `frontNumbers` 必须是长度为 5 的数组。
- `backNumbers` 必须是长度为 2 的数组。
- 所有号码必须是两位字符串，允许后端把 `1` 规范化为 `01`。
- 前区号码范围 `01` 到 `35`。
- 后区号码范围 `01` 到 `12`。
- 同一区域内不允许重复。
- `startDate` 和 `endDate` 必须是 `YYYY-MM-DD`。
- `startDate <= endDate`。
- MVP 建议限制最大回测跨度，例如 10 年，避免单次请求过大。
- 创建投注时账户余额必须大于或等于投注成本。
- MVP 每次只允许提交 1 注，后续再扩展多注。

## 9. 前端设计

### 9.1 实现方式

当前项目没有前端构建链。为了部署简单，MVP 推荐:

- 使用 Fastify 静态资源能力托管 `public/` 目录。
- 前端使用原生 HTML + CSS + TypeScript/JavaScript。
- 不引入 React/Vue，减少构建复杂度。
- UI 使用原生 CSS 实现，不引入重量级组件库。

如后续需要更复杂交互，再升级到 Vite + React。

### 9.2 文件建议

```text
public/
  index.html
  styles.css
  app.js
```

后端新增静态资源服务:

```text
GET / -> public/index.html
GET /app.js
GET /styles.css
```

需要新增依赖:

- 方案 A: 使用 `@fastify/static`
- 方案 B: 手写简单静态文件响应

推荐方案 A。

### 9.3 页面状态

前端维护状态:

- selectedFrontNumbers
- selectedBackNumbers
- latestDraw
- latestSimulationResult
- backtestDateRange
- backtestResult
- historyList
- account
- pointTransactions
- pendingBets
- settledBets
- nextDrawDate
- loading/error 状态

### 9.4 CSS 约束

建议定义一组轻量设计变量:

```css
:root {
  --color-bg: #f7f8fa;
  --color-surface: #ffffff;
  --color-text: #1f2937;
  --color-muted: #6b7280;
  --color-border: #e5e7eb;
  --color-front: #d92d20;
  --color-back: #2563eb;
  --color-success: #15803d;
  --color-warning: #b45309;
}
```

实现要求:

- 页面背景使用浅灰，主要内容使用白色面板。
- 字体使用系统默认 sans-serif。
- 正文和控件字号保持稳定，不随视口宽度缩放。
- 卡片圆角不超过 8px。
- 按钮和输入框高度统一。
- 所有控件在 375px 宽度下不能文字溢出。
- 避免单一红色或蓝色铺满全站，只在号码和重点状态中使用。
- 不使用广告式闪烁、滚动中奖横幅或复杂动画。

### 9.5 文案基调

页面文案保持短句、客观、工具化。

推荐文案:

- “选择号码”
- “最新开奖”
- “历史回测”
- “中奖概率”
- “命中前区”
- “命中后区”
- “仅供模拟分析，不提供购彩服务”

避免文案:

- “马上中大奖”
- “幸运暴击”
- “预测下一期”
- “稳赚”
- “推荐号码”

## 10. 数据同步策略

MVP 继续复用现有同步策略:

- 启动时默认同步最新一期。
- 每天 `21:40` 自动同步最新一期。
- 可通过接口手动同步历史数据。
- 每次同步到新开奖后触发待开奖投注结算。
- 结算任务应具备幂等性，同一投注不能重复发放中奖积分。

为了支持“较长时间范围中奖概率”，建议部署时开启历史同步:

```env
SYNC_HISTORY_ON_BOOT=true
SYNC_PAGE_COUNT=20
SYNC_PAGE_SIZE=30
```

这会在启动时同步最近约 600 期数据。具体页数可根据性能和数据需求调整。

待确认: 默认需要支持多长历史范围，例如最近 1 年、5 年、全部可获取历史。

### 10.1 开奖后结算策略

大乐透通常在开奖日晚上开奖。当前定时任务默认每天 `21:40` 同步一次。

建议策略:

- 保留 `SYNC_CRON=40 21 * * *`。
- 同步最新期开奖成功后调用 `settlePendingBets()`。
- 如果官方接口延迟更新，投注会继续保持 `pending`，下一次同步再结算。
- 手动同步最新开奖和历史开奖后也调用结算任务。
- 结算时只处理 `pending` 状态投注，已结算投注不再处理。

### 10.2 下一期开奖日推断

MVP 按每周一、三、六推断下一期开奖日。

规则:

- 如果当前日期是开奖日且当前时间早于投注截止时间，可绑定当天开奖日。
- 如果当前日期不是开奖日，绑定之后最近的周一、三、六。
- 投注截止时间 MVP 可先设置为当天 `20:00`，避免开奖前后边界混乱。
- 如果后续能从官方接口获取下一期销售截止时间，则替换本地规则。

## 11. 安全与合规

- 页面明确标注“模拟器仅供娱乐和数据分析，不提供购彩服务”。
- 不接入支付。
- 记录用户虚拟投注号码和积分流水，但仅用于模拟账户展示和结算。
- 积分为虚拟积分，不具备现金价值，不能提现、不能转让、不能兑换。
- 同步接口继续支持 `SYNC_API_KEY` 保护。
- 对输入参数进行严格校验，避免异常数据进入服务层。
- 账户积分更新和投注创建需要在数据库事务中完成，避免扣分成功但投注记录失败。
- 投注结算需要在数据库事务中完成，避免中奖积分重复发放。

## 12. 测试计划

### 12.1 单元测试

新增测试:

- 默认账户:
  - 首次初始化发放 100 积分。
  - 重复初始化不重复发放积分。
- 投注扣积分:
  - 投注成功扣除 2 积分。
  - 积分不足不能投注。
  - 投注记录进入 `pending`。
- 结算:
  - 未找到开奖数据时保持 `pending`。
  - 未中奖时状态变为 `settled_lose`，不增加积分。
  - 固定奖中奖时按固定积分入账。
  - 浮动奖中奖时按官方 `stakeAmount` 入账。
  - 重复执行结算不重复入账。
- 号码规范化:
  - `1` -> `01`
  - 非法号码被拒绝
  - 重复号码被拒绝
- 判奖规则:
  - 5+2 => 一等奖
  - 5+1 => 二等奖
  - 5+0 => 三等奖
  - 4+2 => 三等奖
  - 4+1 => 四等奖
  - 0+2 => 七等奖
  - 0+0 => 未中奖
- 日期范围查询:
  - 包含边界日期
  - 空结果
- 回测统计:
  - 总期数
  - 中奖期数
  - 各奖级统计
  - winRate 精度

### 12.2 API 测试

- `GET /api/v1/account`
- `GET /api/v1/account/transactions`
- `POST /api/v1/dlt/bets`
- `GET /api/v1/dlt/bets`
- `POST /api/v1/dlt/bets/settle`
- `POST /api/v1/dlt/simulate/latest`
- `POST /api/v1/dlt/simulate/backtest`
- 非法请求返回 `400`
- 数据不存在时返回明确提示

### 12.3 前端手测

- 完整选号流程。
- 机选和清空。
- 查看初始 100 积分。
- 投注成功后积分减少 2。
- 投注记录显示待开奖。
- 同步开奖后投注记录变为已结算。
- 中奖时账户积分增加中奖积分。
- 历史区间回测。
- 移动端宽度下布局可用。

## 13. 部署方案

继续沿用现有部署方式。

### 13.1 本地

```bash
npm install
npm run dev
```

访问:

```text
http://127.0.0.1:3000/
```

### 13.2 Docker

Dockerfile 需要确保构建产物和 `public/` 被复制到镜像内。

运行:

```bash
docker build -t daletou-web-simulator .
docker run -d \
  --name daletou-web-simulator \
  -p 3000:3000 \
  -e PORT=3000 \
  -e TZ=Asia/Shanghai \
  -e SYNC_HISTORY_ON_BOOT=true \
  -e SYNC_PAGE_COUNT=20 \
  -v $(pwd)/data:/app/data \
  daletou-web-simulator
```

## 14. 迭代计划

### Milestone 1: 后端投注与积分能力

- 新增默认虚拟账户。
- 新增积分流水。
- 新增投注记录。
- 新增投注扣积分事务。
- 新增号码校验和判奖规则。
- 新增待开奖结算任务。
- 新增中奖积分计算。
- 新增最新期模拟 API。
- 新增日期范围查询。
- 新增历史回测 API。
- 补单元测试。

### Milestone 2: 网页 MVP

- 新增静态首页。
- 实现选号、机选、清空。
- 展示账户积分。
- 接入投注接口。
- 展示待开奖和已结算投注记录。
- 接入历史回测。
- 展示近期开奖。

### Milestone 3: 部署完善

- 更新 README。
- 更新 Dockerfile。
- 增加推荐环境变量。
- 本地构建、测试、启动验证。

### Milestone 4: 可选增强

- 多注投注。
- 理论概率表。
- 历史命中趋势图。
- 奖金估算。
- 用户收藏号码。
- 追加投注。
- 复式、胆拖。

## 15. 待确认问题

1. 概率页面默认展示哪种口径?
   - 建议: MVP 默认展示历史回测概率，同时附带理论总中奖概率。
2. 历史回测默认时间范围是多久?
   - 建议: 默认最近 1 年，允许用户自选。
3. 是否需要“多注号码”?
   - 建议: MVP 每次只投一注，后续增强。
4. 是否需要展示奖金金额?
   - 建议: 需要。固定奖展示固定中奖积分，浮动奖展示官方实际中奖积分。
5. 是否考虑追加投注?
   - 建议: MVP 不考虑追加，先只做基本投注 2 积分/注。
6. 前端是否接受原生 HTML/CSS/JS?
   - 建议: 当前项目优先原生实现，部署更简单。
7. 是否需要同步全部历史数据?
   - 建议: 先同步最近 600 期，后续根据需要扩大。
8. 页面文案是否需要强调“非购彩平台”?
   - 建议: 需要，避免误解。
9. UI 风格是否确认走“简洁明了的数据工具”方向?
   - 建议: 确认。避免彩票广告风格，优先清晰、稳定、易读。
10. 初始积分是否固定为 100?
   - 已确认: 初始账户积分为 100。
11. 每注投注成本是否按真实大乐透基本投注 2 元折算为 2 积分?
   - 建议: 是，1 积分代表 1 元虚拟价值。
12. 是否允许用户手动重置积分?
   - 建议: MVP 不提供，避免影响投注流水真实性；后续可做管理功能。
13. 是否需要真实账号系统?
   - 建议: MVP 不需要，先做单一默认虚拟账户。
14. 浮动奖缺少官方金额时如何处理?
   - 建议: 标记 `settlement_failed`，不更新中奖积分，等待后续补偿结算。

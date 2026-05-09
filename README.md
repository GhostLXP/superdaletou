# 大乐透网页版模拟器

一个基于 `Node.js + TypeScript + Fastify + SQLite` 的大乐透网页版模拟器。项目会从中国体彩网公开接口同步超级大乐透真实开奖数据，并提供一个简洁明了的网页界面，支持账户注册登录、虚拟积分投注、等待真实开奖后结算中奖积分，以及历史区间回测中奖概率。

本项目仅用于模拟分析和学习。页面中的投注、积分、中奖积分均为虚拟概念，不提供购彩、支付、提现、兑奖或任何实际交易能力。

## 功能简介

- 网页端大乐透模拟器
  - 前区 `01-35` 选择 5 个号码
  - 后区 `01-12` 选择 2 个号码
  - 支持机选一注和清空
- 账户和虚拟积分
  - 支持注册和登录
  - 每个新用户初始获得 `100` 虚拟积分
  - 每个用户的积分、投注记录和积分流水持久化到 SQLite
- 虚拟积分投注
  - 基本投注每注消耗 `2` 积分
  - 投注成功后立即扣除积分
  - 投注记录进入待开奖状态
  - 等真实开奖数据同步后自动结算中奖积分
- 历史区间中奖概率回测
  - 自定义开始日期和结束日期
  - 基于本地已同步的真实历史开奖逐期匹配
  - 输出总期数、中奖期数、中奖概率和各奖级命中次数
- 开奖数据服务
  - 查询最新开奖
  - 分页查询历史开奖
  - 按期号查询
  - 手动同步最新和历史开奖
- 部署友好
  - SQLite 本地持久化
  - 内置定时同步任务
  - 支持 Docker 部署

## 技术栈

- Runtime: Node.js >= 22
- Language: TypeScript
- Web Framework: Fastify
- Database: SQLite, 使用 Node.js 内置 `node:sqlite`
- Scheduler: node-cron
- Frontend: 原生 HTML/CSS/JavaScript
- Deploy: Docker、ECS、systemd、pm2 均可

## 数据源

默认使用中国体彩网公开接口:

- 最新一期: [getDigitalDrawInfoV1.qry](https://webapi.sporttery.cn/gateway/lottery/getDigitalDrawInfoV1.qry?param=85,0&isVerify=1)
- 历史开奖: [getHistoryPageListV1.qry](https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry?gameNo=85&provinceId=0&pageSize=30&isVerify=1&pageNo=1)

## 本地运行

```bash
npm install
npm run dev
```

默认访问:

```text
http://127.0.0.1:3000/
```

健康检查:

```text
http://127.0.0.1:3000/health
```

## 常用命令

```bash
npm run typecheck
npm run test
npm run build
npm run start
```

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | 服务监听地址 |
| `PORT` | `3000` | 服务端口 |
| `TZ` | `Asia/Shanghai` | 定时任务时区 |
| `DB_PATH` | `./data/dlt.sqlite` | SQLite 文件路径 |
| `SYNC_ON_BOOT` | `true` | 启动时是否同步最新一期 |
| `SYNC_HISTORY_ON_BOOT` | `false` | 启动时是否拉取历史分页 |
| `SYNC_CRON` | `40 21 * * *` | 自动同步 cron 表达式 |
| `SYNC_PAGE_SIZE` | `30` | 历史同步每页条数 |
| `SYNC_PAGE_COUNT` | `1` | 历史同步页数 |
| `REQUEST_TIMEOUT_MS` | `10000` | 请求官方接口超时 |
| `SYNC_API_KEY` | 空 | 如果设置，`POST` 同步接口需要 `x-api-key` |
| `USER_AGENT` | `daletou-service/1.0` | 请求官方接口时的 UA |

为了让历史回测更有数据，部署时建议开启历史同步:

```env
SYNC_HISTORY_ON_BOOT=true
SYNC_PAGE_SIZE=30
SYNC_PAGE_COUNT=20
```

这会在启动时同步最近约 600 期历史开奖。

## 页面入口

| 路径 | 说明 |
| --- | --- |
| `/` | 大乐透网页版模拟器 |
| `/app.js` | 前端交互脚本 |
| `/styles.css` | 前端样式 |

## API 文档

### `GET /health`

服务健康检查。

### `GET /api/v1/dlt/latest`

返回最新一期开奖号码。如果本地数据库为空，会先拉取一次官方最新数据。

### `GET /api/v1/dlt/history?limit=20&offset=0`

分页读取已入库的历史开奖数据。

### `GET /api/v1/dlt/issues/:issue`

按期号查询某一期开奖信息。

### `POST /api/v1/auth/register`

注册账户。注册成功后发放 `100` 虚拟积分并返回登录 token。

```json
{
  "username": "alice",
  "password": "secret1"
}
```

### `POST /api/v1/auth/login`

登录账户并返回 token。后续账户、投注和流水接口需要请求头:

```text
Authorization: Bearer <token>
```

### `GET /api/v1/account`

返回当前登录账户、积分余额和下一期开奖日。

### `GET /api/v1/account/transactions?limit=20&offset=0`

返回当前账户积分流水。

### `POST /api/v1/dlt/bets`

创建一笔虚拟投注。每注消耗 `2` 积分，投注后进入 `pending` 待开奖状态。

```json
{
  "frontNumbers": ["01", "02", "03", "04", "05"],
  "backNumbers": ["01", "02"]
}
```

### `GET /api/v1/dlt/bets?status=pending&limit=20&offset=0`

查询当前账户投注记录。`status` 可选。

### `POST /api/v1/dlt/bets/settle`

手动触发待开奖投注结算。正常情况下，系统在同步到真实开奖数据后会自动结算。

### `POST /api/v1/dlt/simulate/latest`

试玩接口。用用户选择的一注号码，对最新一期真实开奖进行即时判奖，不扣积分，不创建投注记录。

请求示例:

```json
{
  "frontNumbers": ["01", "02", "03", "04", "05"],
  "backNumbers": ["01", "02"]
}
```

响应会包含:

- 用户号码
- 最新开奖数据
- 命中前区数量
- 命中后区数量
- 奖级
- 是否中奖

### `POST /api/v1/dlt/simulate/backtest`

用用户选择的一注号码，在指定日期范围内基于真实历史开奖回测中奖概率。

请求示例:

```json
{
  "frontNumbers": ["01", "02", "03", "04", "05"],
  "backNumbers": ["01", "02"],
  "startDate": "2025-01-01",
  "endDate": "2025-12-31"
}
```

响应会包含:

- 区间总期数
- 中奖期数
- 未中奖期数
- 中奖概率
- 各奖级命中次数
- 每期开奖匹配明细

### `POST /api/v1/dlt/sync/latest`

手动同步最新一期。

### `POST /api/v1/dlt/sync/history?pages=1&pageSize=30`

手动同步历史开奖分页。

如果配置了 `SYNC_API_KEY`，同步接口请求头需要带上:

```text
x-api-key: 你的密钥
```

## 虚拟积分规则

- 新用户初始积分: `100`
- 基本投注成本: `2` 积分/注
- 积分换算: `1` 积分代表 `1` 元的虚拟价值
- 中奖积分: 按真实大乐透基本投注税前奖金折算
- 积分不能充值、提现、转让或兑奖

## 判奖规则

MVP 按当前大乐透基本投注奖级判断，不考虑追加。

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

## 部署流程

### 方案一: Docker 部署

构建镜像:

```bash
docker build -t daletou-web-simulator .
```

运行容器:

```bash
docker run -d \
  --name daletou-web-simulator \
  -p 3000:3000 \
  -e PORT=3000 \
  -e TZ=Asia/Shanghai \
  -e SYNC_HISTORY_ON_BOOT=true \
  -e SYNC_PAGE_SIZE=30 \
  -e SYNC_PAGE_COUNT=20 \
  -v $(pwd)/data:/app/data \
  daletou-web-simulator
```

访问:

```text
http://服务器IP:3000/
```

查看日志:

```bash
docker logs -f daletou-web-simulator
```

停止容器:

```bash
docker stop daletou-web-simulator
docker rm daletou-web-simulator
```

### 方案二: 服务器直接部署

1. 安装 Node.js 22 或更高版本。
2. 上传项目代码到服务器。
3. 安装依赖并构建:

```bash
npm ci
npm run build
```

4. 准备数据目录:

```bash
mkdir -p data
```

5. 启动服务:

```bash
PORT=3000 \
TZ=Asia/Shanghai \
SYNC_HISTORY_ON_BOOT=true \
SYNC_PAGE_SIZE=30 \
SYNC_PAGE_COUNT=20 \
npm run start
```

生产环境建议使用 `pm2` 或 `systemd` 托管进程。

### 方案三: pm2 部署

```bash
npm ci
npm run build
npm install -g pm2
pm2 start dist/server.js --name daletou-web-simulator
pm2 save
```

可按需设置环境变量:

```bash
pm2 restart daletou-web-simulator --update-env
```

## 数据持久化

默认数据库文件:

```text
./data/dlt.sqlite
```

Docker 部署时建议挂载:

```text
$(pwd)/data:/app/data
```

这样容器重建后历史开奖数据仍会保留。

## 开发说明

主要目录:

```text
src/
  app.ts
  server.ts
  db.ts
  config.ts
  repositories/
  services/
public/
  index.html
  styles.css
  app.js
test/
  dlt-service.test.ts
docs/
  SDD-daletou-web-simulator.md
```

新增模拟能力主要位于:

- `src/services/dlt-simulator-service.ts`
- `POST /api/v1/dlt/simulate/latest`
- `POST /api/v1/dlt/simulate/backtest`

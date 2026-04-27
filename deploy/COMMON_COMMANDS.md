# 大乐透服务常用命令

适用于服务器部署目录为 `/opt/daletou` 的场景。如果你的实际目录不同，把下面命令里的路径替换掉即可。

## 1. 进入项目

```bash
cd /opt/daletou
pwd
ls -la
```

## 2. 环境与依赖检查

```bash
node -v
npm -v
cat .env
```

项目要求 Node.js `22+`。

## 3. 首次部署

```bash
cd /opt/daletou
npm ci
cp .env.example .env
npm run build
npm start
```

## 4. 日常开发命令

```bash
cd /opt/daletou
npm run dev
```

```bash
cd /opt/daletou
npm run typecheck
```

```bash
cd /opt/daletou
npm run test
```

```bash
cd /opt/daletou
npm run build
```

## 5. 生产启动命令

前台启动:

```bash
cd /opt/daletou
npm start
```

直接执行构建产物:

```bash
cd /opt/daletou
node dist/server.js
```

后台启动:

```bash
cd /opt/daletou
nohup npm start > app.log 2>&1 &
```

查看后台日志:

```bash
cd /opt/daletou
tail -f app.log
```

## 6. 推荐使用 pm2 常驻运行

安装:

```bash
npm install -g pm2
```

启动:

```bash
cd /opt/daletou
pm2 start npm --name daletou -- start
```

查看状态:

```bash
pm2 status
pm2 show daletou
```

查看日志:

```bash
pm2 logs daletou
```

重启:

```bash
pm2 restart daletou
```

停止:

```bash
pm2 stop daletou
```

删除:

```bash
pm2 delete daletou
```

保存开机自启配置:

```bash
pm2 save
pm2 startup
```

## 7. 健康检查与接口调试

本机健康检查:

```bash
curl http://127.0.0.1:3000/health
```

查询最新一期:

```bash
curl http://127.0.0.1:3000/api/v1/dlt/latest
```

查询历史数据:

```bash
curl "http://127.0.0.1:3000/api/v1/dlt/history?limit=10&offset=0"
```

按期号查询:

```bash
curl http://127.0.0.1:3000/api/v1/dlt/issues/25001
```

手动同步最新一期:

```bash
curl -X POST http://127.0.0.1:3000/api/v1/dlt/sync/latest
```

如果配置了 `SYNC_API_KEY`:

```bash
curl -X POST \
  -H "x-api-key: your_api_key" \
  http://127.0.0.1:3000/api/v1/dlt/sync/latest
```

手动同步历史数据:

```bash
curl -X POST "http://127.0.0.1:3000/api/v1/dlt/sync/history?pages=1&pageSize=30"
```

## 8. 外网访问测试

把下面的 `your_server_ip` 替换成服务器公网 IP:

```bash
curl http://your_server_ip:3000/health
```

如果本机能访问，外网不能访问，重点检查:

1. 服务是否监听在 `0.0.0.0`
2. 服务器防火墙是否放行 `3000`
3. 阿里云安全组是否放行 `3000`

查看监听端口:

```bash
ss -lntp | grep 3000
```

如果系统装了 `lsof`，也可以执行:

```bash
lsof -iTCP:3000 -sTCP:LISTEN -P -n
```

## 9. 防火墙常用命令

CentOS / Alibaba Cloud Linux 常见:

```bash
firewall-cmd --permanent --add-port=3000/tcp
firewall-cmd --reload
firewall-cmd --list-ports
```

Ubuntu 常见:

```bash
ufw allow 3000/tcp
ufw status
```

## 10. 进程排查

查看 Node 进程:

```bash
ps -ef | grep node
```

查看 npm 进程:

```bash
ps -ef | grep npm
```

结束指定进程:

```bash
kill -15 PID
```

强制结束:

```bash
kill -9 PID
```

## 11. 为什么服务会自己退出

如果你是直接在 SSH 或宝塔终端里执行 `npm start`，关闭窗口后进程通常会退出。建议用 `pm2` 或 `nohup`。

查看最近系统日志:

```bash
journalctl -n 200 --no-pager
```

检查是否被系统 OOM 杀掉:

```bash
dmesg -T | grep -Ei "killed process|out of memory|oom"
```

## 12. 数据文件检查

数据库默认位置:

```bash
cd /opt/daletou
ls -la data
```

查看数据库文件大小:

```bash
du -h data/dlt.sqlite
```

如果系统安装了 sqlite3:

```bash
sqlite3 data/dlt.sqlite ".tables"
sqlite3 data/dlt.sqlite "select issue, draw_date, winning_numbers from lottery_draws order by draw_date desc limit 10;"
```

## 13. 更新代码后的常用流程

```bash
cd /opt/daletou
git pull
npm ci
npm run build
pm2 restart daletou
```

如果不是用 pm2:

```bash
cd /opt/daletou
pkill -f "node dist/server.js"
nohup npm start > app.log 2>&1 &
```

## 14. 一组最常用的排查顺序

```bash
cd /opt/daletou
node -v
cat .env
pm2 status
pm2 logs daletou --lines 100
ss -lntp | grep 3000
curl http://127.0.0.1:3000/health
curl http://your_server_ip:3000/health
```

const TOKEN_KEY = 'daletou_token';

const state = {
  token: localStorage.getItem(TOKEN_KEY),
  account: null,
  nextDrawDate: null,
  selectedFront: [],
  selectedBack: [],
  latestDraw: null,
  history: [],
  bets: [],
  transactions: []
};

const elements = {
  serviceStatus: document.querySelector('#serviceStatus'),
  logoutButton: document.querySelector('#logoutButton'),
  authPanel: document.querySelector('#authPanel'),
  dashboard: document.querySelector('#dashboard'),
  mainGrid: document.querySelector('#mainGrid'),
  historyPanel: document.querySelector('#historyPanel'),
  transactionsPanel: document.querySelector('#transactionsPanel'),
  usernameInput: document.querySelector('#usernameInput'),
  passwordInput: document.querySelector('#passwordInput'),
  loginButton: document.querySelector('#loginButton'),
  registerButton: document.querySelector('#registerButton'),
  authMessage: document.querySelector('#authMessage'),
  balancePoints: document.querySelector('#balancePoints'),
  nextDrawDate: document.querySelector('#nextDrawDate'),
  latestIssue: document.querySelector('#latestIssue'),
  latestNumbers: document.querySelector('#latestNumbers'),
  selectionSummary: document.querySelector('#selectionSummary'),
  selectedTicket: document.querySelector('#selectedTicket'),
  frontGrid: document.querySelector('#frontGrid'),
  backGrid: document.querySelector('#backGrid'),
  randomButton: document.querySelector('#randomButton'),
  clearButton: document.querySelector('#clearButton'),
  betButton: document.querySelector('#betButton'),
  betMessage: document.querySelector('#betMessage'),
  settleButton: document.querySelector('#settleButton'),
  betList: document.querySelector('#betList'),
  startDate: document.querySelector('#startDate'),
  endDate: document.querySelector('#endDate'),
  backtestButton: document.querySelector('#backtestButton'),
  backtestResult: document.querySelector('#backtestResult'),
  historyList: document.querySelector('#historyList'),
  transactionList: document.querySelector('#transactionList')
};

function padNumber(value) {
  return String(value).padStart(2, '0');
}

function sortNumbers(numbers) {
  return [...numbers].sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10));
}

function formatPercent(value) {
  return `${(value * 100).toFixed(2)}%`;
}

function isTicketComplete() {
  return state.selectedFront.length === 5 && state.selectedBack.length === 2;
}

function ticketPayload() {
  return {
    frontNumbers: state.selectedFront,
    backNumbers: state.selectedBack
  };
}

function authHeaders() {
  return state.token
    ? {
        authorization: `Bearer ${state.token}`
      }
    : {};
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      ...(options.headers ?? {}),
      ...authHeaders()
    }
  });
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.message || '请求失败');
  }

  return payload;
}

function renderNumberGrid(container, area, max) {
  const fragment = document.createDocumentFragment();

  for (let index = 1; index <= max; index += 1) {
    const number = padNumber(index);
    const button = document.createElement('button');
    button.className = `number-button ${area}`;
    button.type = 'button';
    button.textContent = number;
    button.dataset.area = area;
    button.dataset.number = number;
    button.addEventListener('click', () => toggleNumber(area, number));
    fragment.append(button);
  }

  container.append(fragment);
}

function toggleNumber(area, number) {
  const key = area === 'front' ? 'selectedFront' : 'selectedBack';
  const limit = area === 'front' ? 5 : 2;
  const selected = state[key];

  if (selected.includes(number)) {
    state[key] = selected.filter((item) => item !== number);
  } else if (selected.length < limit) {
    state[key] = sortNumbers([...selected, number]);
  }

  render();
}

function randomPick(max, count) {
  const pool = Array.from({ length: max }, (_, index) => padNumber(index + 1));
  const result = [];

  while (result.length < count) {
    const index = Math.floor(Math.random() * pool.length);
    result.push(pool.splice(index, 1)[0]);
  }

  return sortNumbers(result);
}

function clearTicket() {
  state.selectedFront = [];
  state.selectedBack = [];
  elements.betMessage.textContent = '';
  elements.backtestResult.innerHTML = '<div class="empty-state">请选择号码并设置日期范围</div>';
  render();
}

function randomTicket() {
  state.selectedFront = randomPick(35, 5);
  state.selectedBack = randomPick(12, 2);
  elements.betMessage.textContent = '';
  render();
}

function renderAuthState() {
  const loggedIn = Boolean(state.account);
  elements.authPanel.hidden = loggedIn;
  elements.dashboard.hidden = !loggedIn;
  elements.mainGrid.hidden = !loggedIn;
  elements.historyPanel.hidden = !loggedIn;
  elements.transactionsPanel.hidden = !loggedIn;
  elements.logoutButton.hidden = !loggedIn;
}

function renderDashboard() {
  if (!state.account) {
    return;
  }

  elements.balancePoints.textContent = String(state.account.balancePoints);
  elements.nextDrawDate.textContent = state.nextDrawDate ?? '--';

  if (state.latestDraw) {
    elements.latestIssue.textContent = state.latestDraw.issue;
    elements.latestNumbers.textContent = state.latestDraw.winningNumbers;
  }
}

function renderSelection() {
  elements.selectionSummary.textContent = `前区 ${state.selectedFront.length}/5，后区 ${state.selectedBack.length}/2`;
  elements.selectedTicket.textContent = isTicketComplete()
    ? `${state.selectedFront.join(' ')} + ${state.selectedBack.join(' ')}`
    : '--';

  document.querySelectorAll('.number-button').forEach((button) => {
    const area = button.dataset.area;
    const number = button.dataset.number;
    const selected = area === 'front'
      ? state.selectedFront.includes(number)
      : state.selectedBack.includes(number);

    button.classList.toggle('selected', selected);
  });

  const enoughPoints = (state.account?.balancePoints ?? 0) >= 2;
  elements.betButton.disabled = !isTicketComplete() || !enoughPoints;
  elements.backtestButton.disabled = !isTicketComplete() || !elements.startDate.value || !elements.endDate.value;
}

function statusText(status) {
  const map = {
    pending: '待开奖',
    settled_win: '已中奖',
    settled_lose: '未中奖',
    settlement_failed: '结算失败',
    cancelled: '已取消'
  };
  return map[status] ?? status;
}

function renderBets() {
  if (state.bets.length === 0) {
    elements.betList.innerHTML = '<div class="empty-state">暂无投注记录</div>';
    return;
  }

  elements.betList.innerHTML = state.bets.map((bet) => `
    <div class="bet-item">
      <div>
        <strong>${bet.frontNumbers.join(' ')} + ${bet.backNumbers.join(' ')}</strong>
        <span>${bet.createdAt.slice(0, 10)} 投注，目标 ${bet.targetDrawDate}</span>
      </div>
      <div class="bet-meta">
        <span class="status-tag ${bet.status}">${statusText(bet.status)}</span>
        <strong>${bet.prizeLevel ?? '--'} / ${bet.prizePoints} 积分</strong>
      </div>
    </div>
  `).join('');
}

function renderTransactions() {
  if (state.transactions.length === 0) {
    elements.transactionList.innerHTML = '<div class="empty-state">暂无积分流水</div>';
    return;
  }

  elements.transactionList.innerHTML = state.transactions.map((transaction) => `
    <div class="history-item transaction-item">
      <strong>${transaction.points > 0 ? '+' : ''}${transaction.points}</strong>
      <span>${transaction.createdAt.slice(0, 10)}</span>
      <div>
        <span>${transaction.description}</span>
        <small>余额 ${transaction.balanceAfter}</small>
      </div>
    </div>
  `).join('');
}

function renderBacktest(data) {
  const levelItems = Object.entries(data.summary.prizeLevelCounts)
    .map(([level, count]) => `
      <div class="level-item">
        <span>${level}</span>
        <strong>${count}</strong>
      </div>
    `)
    .join('');

  elements.backtestResult.innerHTML = `
    <div class="result-summary">
      <div class="metric-grid">
        <div class="metric">
          <span>区间总期数</span>
          <strong>${data.summary.totalDraws}</strong>
        </div>
        <div class="metric">
          <span>中奖期数</span>
          <strong>${data.summary.winningDraws}</strong>
        </div>
        <div class="metric">
          <span>中奖概率</span>
          <strong>${formatPercent(data.summary.winRate)}</strong>
        </div>
      </div>
      <div class="level-list">${levelItems}</div>
    </div>
  `;
}

function renderHistory() {
  if (state.history.length === 0) {
    elements.historyList.innerHTML = '<div class="empty-state">暂无历史开奖数据</div>';
    return;
  }

  elements.historyList.innerHTML = state.history.map((draw) => `
    <div class="history-item">
      <strong>${draw.issue}</strong>
      <span>${draw.drawDate}</span>
      <div class="number-tags">
        ${draw.frontNumbers.map((number) => `<span class="tag front">${number}</span>`).join('')}
        ${draw.backNumbers.map((number) => `<span class="tag back">${number}</span>`).join('')}
      </div>
    </div>
  `).join('');
}

function render() {
  renderAuthState();
  renderDashboard();
  renderSelection();
  renderBets();
  renderTransactions();
  renderHistory();
}

async function authenticate(mode) {
  elements.authMessage.textContent = '';
  const username = elements.usernameInput.value.trim();
  const password = elements.passwordInput.value;

  try {
    const payload = await requestJson(`/api/v1/auth/${mode}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json'
      },
      body: JSON.stringify({ username, password })
    });

    state.token = payload.data.token;
    localStorage.setItem(TOKEN_KEY, state.token);
    await loadPrivateData();
  } catch (error) {
    elements.authMessage.textContent = error instanceof Error ? error.message : '认证失败';
  }
}

function logout() {
  state.token = null;
  state.account = null;
  state.bets = [];
  state.transactions = [];
  localStorage.removeItem(TOKEN_KEY);
  render();
}

async function loadPublicData() {
  try {
    const [health, latest, history] = await Promise.all([
      requestJson('/health'),
      requestJson('/api/v1/dlt/latest'),
      requestJson('/api/v1/dlt/history?limit=20&offset=0')
    ]);

    elements.serviceStatus.textContent = health.status === 'ok' ? '服务正常' : '服务异常';
    elements.serviceStatus.classList.toggle('ok', health.status === 'ok');
    state.latestDraw = latest.data;
    state.history = history.data;
  } catch (error) {
    elements.serviceStatus.textContent = '加载失败';
    elements.latestNumbers.textContent = error instanceof Error ? error.message : '请求失败';
  }
}

async function loadPrivateData() {
  if (!state.token) {
    render();
    return;
  }

  try {
    const [account, bets, transactions] = await Promise.all([
      requestJson('/api/v1/account'),
      requestJson('/api/v1/dlt/bets?limit=20&offset=0'),
      requestJson('/api/v1/account/transactions?limit=20&offset=0')
    ]);

    state.account = account.data;
    state.nextDrawDate = account.nextDrawDate;
    state.bets = bets.data;
    state.transactions = transactions.data;
  } catch {
    logout();
  }

  render();
}

async function createBet() {
  if (!isTicketComplete()) {
    return;
  }

  elements.betMessage.textContent = '正在投注';

  try {
    const payload = await requestJson('/api/v1/dlt/bets', {
      method: 'POST',
      headers: {
        'content-type': 'application/json'
      },
      body: JSON.stringify(ticketPayload())
    });

    state.account = payload.data.account;
    elements.betMessage.textContent = `投注成功，目标开奖日 ${payload.data.bet.targetDrawDate}`;
    state.selectedFront = [];
    state.selectedBack = [];
    await loadPrivateData();
  } catch (error) {
    elements.betMessage.textContent = error instanceof Error ? error.message : '投注失败';
  }

  render();
}

async function settleBets() {
  elements.betMessage.textContent = '正在结算';

  try {
    const payload = await requestJson('/api/v1/dlt/bets/settle', {
      method: 'POST'
    });
    elements.betMessage.textContent = `检查 ${payload.data.checkedCount} 笔，结算 ${payload.data.settledCount} 笔`;
    await loadPrivateData();
  } catch (error) {
    elements.betMessage.textContent = error instanceof Error ? error.message : '结算失败';
  }
}

async function backtest() {
  if (!isTicketComplete()) {
    return;
  }

  elements.backtestResult.innerHTML = '<div class="empty-state">正在回测</div>';

  try {
    const payload = await requestJson('/api/v1/dlt/simulate/backtest', {
      method: 'POST',
      headers: {
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        ...ticketPayload(),
        startDate: elements.startDate.value,
        endDate: elements.endDate.value
      })
    });
    renderBacktest(payload.data);
  } catch (error) {
    elements.backtestResult.innerHTML = `<div class="empty-state message">${error instanceof Error ? error.message : '回测失败'}</div>`;
  }

  renderSelection();
}

function setDefaultDates() {
  const end = new Date();
  const start = new Date();
  start.setFullYear(end.getFullYear() - 1);
  elements.endDate.value = end.toISOString().slice(0, 10);
  elements.startDate.value = start.toISOString().slice(0, 10);
}

renderNumberGrid(elements.frontGrid, 'front', 35);
renderNumberGrid(elements.backGrid, 'back', 12);
setDefaultDates();
render();

elements.loginButton.addEventListener('click', () => authenticate('login'));
elements.registerButton.addEventListener('click', () => authenticate('register'));
elements.logoutButton.addEventListener('click', logout);
elements.randomButton.addEventListener('click', randomTicket);
elements.clearButton.addEventListener('click', clearTicket);
elements.betButton.addEventListener('click', createBet);
elements.settleButton.addEventListener('click', settleBets);
elements.backtestButton.addEventListener('click', backtest);
elements.startDate.addEventListener('change', renderSelection);
elements.endDate.addEventListener('change', renderSelection);

await loadPublicData();
await loadPrivateData();

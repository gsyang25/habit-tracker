let categoryDates = Object.create(null);
let openBackfillFor = null;

function dateKeyAgo(days) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toLocaleDateString('en-CA');
}
function allowedBackfillDates() {
  return [0, 1, 2, 3].map(dateKeyAgo);
}
function categoryDate(categoryId) {
  const date = categoryDates[categoryId] || today();
  return allowedBackfillDates().includes(date) ? date : today();
}
function dayLog(day = today()) {
  return state.logs[day] || (state.logs[day] = {});
}
function isDone(categoryId, subId, day = today()) {
  return !!dayLog(day)[categoryId + ':' + subId]?.done;
}
function getSubDone(cat, day = today()) {
  return cat.subs.filter(sub => !sub.hidden && isDone(cat.id, sub.id, day)).length;
}
function getTodayStats(day = today()) {
  const goals = state.categories.filter(cat => cat.id !== 'sexual');
  const total = goals.reduce((sum, cat) => sum + cat.subs.filter(sub => !sub.hidden).length, 0);
  const done = goals.reduce((sum, cat) => sum + getSubDone(cat, day), 0);
  return { total, done, pct: total ? Math.round(done / total * 100) : 0 };
}
function goalCount(day) {
  return Object.entries(state.logs[day] || {}).filter(([key, value]) =>
    value?.done && !key.startsWith('sexual:') && key !== 'todos' && key !== 'summary'
  ).length;
}
function getStreak() {
  let count = 0;
  const date = new Date();
  if (!goalCount(today())) date.setDate(date.getDate() - 1);
  for (let i = 0; i < 400; i++) {
    const key = date.toLocaleDateString('en-CA');
    if (!goalCount(key)) break;
    count++;
    date.setDate(date.getDate() - 1);
  }
  return count;
}
function prepareFeatureData() {
  if (!state || !Array.isArray(state.categories)) return;
  const category = state.categories.find(item => item.id === 'sexual');
  if (!category) return;
  category.subs ||= [];
  const legacy = ['按计划度过今天', '分别记录自慰与性生活（自愿）'];
  for (const item of category.subs) {
    if (legacy.includes(item.name) && !item.hidden) {
      item.hidden = true;
      prepareFeatureData.changed = true;
    }
  }
  const names = ['性生活', '自慰', '接触性相关内容', '以上都无'];
  for (const name of names) {
    let item = category.subs.find(sub => sub.name === name);
    if (!item) {
      item = { id: 'sexual-' + Date.now() + '-' + category.subs.length, name: name };
      category.subs.push(item);
      prepareFeatureData.changed = true;
    }
    if (item.hidden) {
      item.hidden = false;
      prepareFeatureData.changed = true;
    }
  }
  if (prepareFeatureData.changed) {
    if (vaultKey) persistVault();
    else localStorage.setItem(STORE_KEY, JSON.stringify(state));
    prepareFeatureData.changed = false;
  }
}
function render() {
  prepareFeatureData();
  renderDate();
  renderDayTools();
  renderToday();
  renderRecord();
  renderStats();
  renderManage();
}
function displayDate(day) {
  return new Date(day + 'T12:00:00').toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}
function renderDate() {
  const date = new Date(today() + 'T12:00:00');
  document.querySelector('#header-date').textContent = date.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });
  document.querySelector('#progress-kicker').textContent = 'TODAY';
  document.querySelector('#date-line').textContent = date.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }) + ' · 今天，慢慢来';
}
function renderDayTools() {
  const log = dayLog(today());
  const todos = Array.isArray(log.todos) ? log.todos : [];
  document.querySelector('#todo-list').innerHTML = todos.length ? todos.map(todo =>
    '<li class="todo-row ' + (todo.done ? 'done' : '') + '">' +
    '<button type="button" class="todo-toggle" data-toggle-todo="' + esc(todo.id) +
    '" aria-label="' + (todo.done ? '取消完成' : '标记完成') + '：' + esc(todo.text) + '">' +
    (todo.done ? '√' : '') + '</button><span>' + esc(todo.text) + '</span>' +
    '<button type="button" class="todo-remove" data-remove-todo="' + esc(todo.id) +
    '" aria-label="删除待办">×</button></li>'
  ).join('') : '<li class="todo-empty">还没有待办，添加一件今天想做的小事。</li>';
  document.querySelector('#daily-summary').value = log.summary || '';
  document.querySelector('#summary-date').textContent = '今天的总结';
}
function renderBackfillMenu(categoryId, selectedDate) {
  const open = openBackfillFor === categoryId;
  const dates = allowedBackfillDates();
  return '<div class="backfill-wrap"><button type="button" class="backfill-toggle ' +
    (selectedDate === today() ? '' : 'has-date') + '" data-open-backfill="' + esc(categoryId) +
    '" aria-expanded="' + open + '">' +
    (selectedDate === today() ? '补打卡' : '补录 ' + displayDate(selectedDate)) +
    '</button>' + (open
      ? '<div class="backfill-menu"><span>选择此分类的记录日期</span><div class="backfill-options">' +
        dates.map((day, index) =>
          '<button type="button" class="backfill-day-button ' + (day === selectedDate ? 'selected' : '') +
          '" data-backfill-cat="' + esc(categoryId) + '" data-backfill-date="' + day + '">' +
          (index === 0 ? '今天' : displayDate(day)) + '</button>'
        ).join('') + '</div></div>'
      : '') + '</div>';
}
function renderToday() {
  const stats = getTodayStats(today());
  document.querySelector('#nav-count').textContent = stats.done + '/' + stats.total;
  document.querySelector('#progress-label').textContent = '今天完成 ' + stats.done + ' / ' + stats.total + ' 项';
  document.querySelector('#progress-percent').textContent = stats.pct + '%';
  document.querySelector('#progress-fill').style.width = stats.pct + '%';
  document.querySelector('#targets-heading').textContent = '今天的目标';
  document.querySelector('#targets-instruction').textContent =
    '每项点 √ 记完成，点 × 记未完成；要补录请在对应分类里选择日期。';
  const grid = document.querySelector('#category-grid');
  if (!state.categories.length) {
    grid.innerHTML = '<div class="empty-state">还没有目标分类，添加一个你想坚持的小目标吧。</div>';
    return;
  }
  grid.innerHTML = state.categories.map(cat => {
    const date = categoryDate(cat.id);
    const log = dayLog(date);
    const subs = cat.subs.filter(sub => !sub.hidden);
    const backfill = renderBackfillMenu(cat.id, date);
    const dateLabel = date === today() ? '今天' : '补录 · ' + displayDate(date);
    if (cat.id === 'sexual') {
      const chosen = subs.filter(sub => log[cat.id + ':' + sub.id]?.done);
      const chips = subs.map(sub => {
        const active = !!log[cat.id + ':' + sub.id]?.done;
        return '<button type="button" class="choice-chip ' + (active ? 'selected' : '') +
          '" data-sexual-choice="' + esc(sub.id) + '" aria-pressed="' + active + '">' + esc(sub.name) + '</button>';
      }).join('');
      return '<article class="category-card"><div class="card-top"><span class="card-icon">' + esc(cat.icon) +
        '</span><span class="card-streak">' + (chosen.length ? chosen.length + ' 项已选' : '尚未记录') +
        '</span></div><h3>' + esc(cat.name) + '</h3><p class="goal-text">按自己的计划，温和地记录，不作评价。</p>' +
        '<div class="sexual-choices"><small>' + dateLabel + '的情况 · 可多选</small><div class="choice-list">' + chips +
        '</div></div><div class="card-footer"><small>仅记录，不作评价</small><div class="card-actions">' +
        '<button class="mini-button" data-add-sub="' + esc(cat.id) + '">＋ 细分</button>' + backfill +
        '</div></div></article>';
    }
    const complete = getSubDone(cat, date);
    const rows = subs.map(sub => {
      const entry = log[cat.id + ':' + sub.id];
      const status = entry?.status || (entry?.done ? 'done' : '');
      return '<div class="subgoal-row"><span class="subgoal-name">' + esc(sub.name) +
        '</span><small class="tiny-streak">' + (getSubStreak(cat.id, sub.id) ? '🔥' + getSubStreak(cat.id, sub.id) : '') +
        '</small><div class="status-actions"><button class="status-button success ' + (status === 'done' ? 'active' : '') +
        '" data-status="done" data-cat="' + esc(cat.id) + '" data-sub="' + esc(sub.id) +
        '" aria-label="完成：' + esc(sub.name) + '" title="标记完成">√</button><button class="status-button missed ' +
        (status === 'missed' ? 'active' : '') + '" data-status="missed" data-cat="' + esc(cat.id) +
        '" data-sub="' + esc(sub.id) + '" aria-label="未完成：' + esc(sub.name) +
        '" title="标记未完成">×</button></div><button class="remove-sub" data-remove-sub="' + esc(cat.id) +
        '" data-sub="' + esc(sub.id) + '" aria-label="删除细分：' + esc(sub.name) + '" title="删除此细分">🗑</button></div>';
    }).join('');
    const smoke = cat.id === 'smoke' ? '<label class="smoke-entry"><span>' + dateLabel +
      '抽了</span><input type="number" min="0" step="1" inputmode="numeric" data-smoke-count aria-label="' +
      dateLabel + '抽烟数量" placeholder="支数" value="' + (log.smokeCount ?? '') +
      '"><span>支</span></label>' : '';
    return '<article class="category-card"><div class="card-top"><span class="card-icon">' + esc(cat.icon) +
      '</span><span class="card-streak">' + dateLabel + ' · <b>' + complete + '</b> / ' + subs.length +
      ' 完成</span></div><h3>' + esc(cat.name) + '</h3><p class="goal-text">' +
      esc(cat.goal || '按自己的节奏，完成今天的小目标') + '</p>' + smoke + '<div class="subgoal-list">' + rows +
      '</div><div class="card-footer"><small>' + (cat.reminder ? '◷ ' + esc(cat.reminder) + ' 提醒' : '每天一点点') +
      '</small><div class="card-actions"><button class="mini-button" data-add-sub="' + esc(cat.id) +
      '">＋ 细分</button>' + (subs.length === 0 ? '<button class="mini-button done" data-quick="' + esc(cat.id) +
      '">记录</button>' : '') + backfill + '</div></div></article>';
  }).join('');
}
function renderStats() {
  const days = lastNDays(statsDays);
  const completed = days.reduce((sum, day) => sum + goalCount(day), 0);
  const todayStats = getTodayStats(today());
  document.querySelector('#review-summary').innerHTML =
    '<article class="summary-card"><small>近 ' + statsDays + ' 天完成</small><strong>' + completed +
    '</strong><span>项小小的坚持</span></article><article class="summary-card"><small>今日完成率</small><strong>' +
    todayStats.pct + '%</strong><span>按今天设定的目标计算</span></article><article class="summary-card"><small>连续记录</small><strong>' +
    getStreak() + ' 天</strong><span>只按目标打卡计算</span></article>';
  const smoke = days.map(day => Object.prototype.hasOwnProperty.call(state.logs[day] || {}, 'smokeCount') ? Number(state.logs[day].smokeCount) : null);
  const recorded = smoke.filter(value => value !== null);
  const max = Math.max(1, ...recorded);
  document.querySelector('#smoke-stats').innerHTML =
    '<div class="chart-bars range-' + statsDays + '">' + days.map((day, index) =>
      '<div class="chart-column ' + (smoke[index] === null ? 'unrecorded' : '') + '"><b>' +
      (smoke[index] === null ? '·' : smoke[index]) + '</b><i style="height:' +
      (smoke[index] === null ? 4 : Math.max(5, smoke[index] / max * 100)) + '%"></i><small>' +
      new Date(day + 'T12:00:00').toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }) +
      '</small></div>'
    ).join('') + '</div><div class="chart-caption">' + recorded.reduce((sum, value) => sum + value, 0) +
    ' 支 · 已记录 ' + recorded.length + ' / ' + statsDays + ' 天（· 表示未记录）</div>';
  document.querySelector('#habit-stats').innerHTML = state.categories.map(cat =>
    cat.subs.filter(sub => !sub.hidden).map(sub => {
      const name = esc(sub.name);
      const label = esc(cat.name);
      return '<article class="habit-stat-card"><div class="habit-stat-title"><strong>' + esc(cat.icon) + ' ' +
        name + '</strong><small>' + label + '</small></div><div class="habit-day-grid range-' + statsDays + '">' +
        days.map(day => {
          const entry = (state.logs[day] || {})[cat.id + ':' + sub.id];
          const sexualRecordExists = cat.id === 'sexual' && cat.subs.some(choice =>
            !choice.hidden && !!(state.logs[day] || {})['sexual:' + choice.id]?.done
          );
          const status = entry?.status || (entry?.done ? 'done' : sexualRecordExists ? 'missed' : '');
          const dayLabel = new Date(day + 'T12:00:00').toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
          return '<div class="habit-day"><small>' + dayLabel + '</small><span class="' +
            (status === 'done' ? 'day-done' : status === 'missed' ? 'day-missed' : 'day-empty') + '">' +
            (status === 'done' ? '√' : status === 'missed' ? '×' : '·') + '</span></div>';
        }).join('') + '</div></article>';
    }).join('')
  ).join('') || '<div class="empty-state">添加细分目标后，这里会显示每日统计。</div>';
  const week = lastNDays(7);
  const maxDone = Math.max(1, ...week.map(goalCount));
  document.querySelector('#weekly-stats').innerHTML = week.map(day => {
    const count = goalCount(day);
    return '<div class="weekly-row"><span>' +
      new Date(day + 'T12:00:00').toLocaleDateString('zh-CN', { weekday: 'short', month: 'numeric', day: 'numeric' }) +
      '</span><div><i style="width:' + count / maxDone * 100 + '%"></i></div><b>' + count + '</b></div>';
  }).join('');
}
function renderManage() {
  const list = document.querySelector('#manage-list');
  if (!state.categories.length) {
    list.innerHTML = '<div class="empty-state">暂时没有分类。添加一个开始吧。</div>';
    return;
  }
  list.innerHTML = state.categories.map(cat =>
    '<div class="manage-row"><span class="card-icon">' + esc(cat.icon) +
    '</span><div class="manage-info"><strong>' + esc(cat.name) + '</strong><p>' +
    cat.subs.filter(sub => !sub.hidden).length + ' 个细分目标 · ' + esc(cat.goal || '未设置每日目标') +
    '</p></div><button data-add-sub="' + esc(cat.id) + '">＋ 添加细分</button><button data-edit="' +
    esc(cat.id) + '">编辑</button><button data-delete="' + esc(cat.id) + '">删除</button></div>'
  ).join('');
}
document.addEventListener('click', event => {
  const openButton = event.target.closest('[data-open-backfill]');
  if (openButton) {
    openBackfillFor = openBackfillFor === openButton.dataset.openBackfill ? null : openButton.dataset.openBackfill;
    render();
    return;
  }
  const backfillDate = event.target.closest('[data-backfill-cat]');
  if (backfillDate) {
    const cat = backfillDate.dataset.backfillCat;
    const date = backfillDate.dataset.backfillDate;
    if (allowedBackfillDates().includes(date)) {
      categoryDates[cat] = date;
      openBackfillFor = null;
      render();
      showToast('已切换到 ' + (date === today() ? '今天' : displayDate(date)) + '，只影响这个分类');
    }
    return;
  }
  const choice = event.target.closest('[data-sexual-choice]');
  if (choice) {
    const category = state.categories.find(item => item.id === 'sexual');
    const sub = category?.subs.find(item => item.id === choice.dataset.sexualChoice);
    if (!category || !sub) return;
    const log = dayLog(categoryDate('sexual'));
    const none = category.subs.find(item => item.name === '以上都无');
    if (sub.name === '以上都无') {
      const wasSelected = !!log['sexual:' + sub.id]?.done;
      for (const item of category.subs) delete log['sexual:' + item.id];
      if (!wasSelected) log['sexual:' + sub.id] = { done: true, status: 'done', at: new Date().toISOString() };
    } else {
      if (none) delete log['sexual:' + none.id];
      const key = 'sexual:' + sub.id;
      if (log[key]?.done) delete log[key];
      else log[key] = { done: true, status: 'done', at: new Date().toISOString() };
    }
    save();
    showToast('当天记录已更新');
    return;
  }
  const toggle = event.target.closest('[data-toggle-todo]');
  if (toggle) {
    const item = (dayLog(today()).todos || []).find(todo => String(todo.id) === toggle.dataset.toggleTodo);
    if (item) item.done = !item.done;
    save();
    return;
  }
  const remove = event.target.closest('[data-remove-todo]');
  if (remove) {
    const log = dayLog(today());
    log.todos = (log.todos || []).filter(todo => String(todo.id) !== remove.dataset.removeTodo);
    save();
    showToast('待办已删除');
  }
});
document.querySelector('#todo-form').addEventListener('submit', event => {
  event.preventDefault();
  const input = document.querySelector('#todo-input');
  const text = input.value.trim();
  if (!text) return;
  const log = dayLog(today());
  log.todos ||= [];
  log.todos.push({ id: String(Date.now()) + Math.random().toString(36).slice(2, 6), text: text, done: false });
  input.value = '';
  save();
  showToast('已添加到待办');
});
document.querySelector('#save-summary').addEventListener('click', () => {
  dayLog(today()).summary = document.querySelector('#daily-summary').value.trim();
  save();
  showToast('今天的总结已保存');
});
prepareFeatureData.changed = false;

// The overview is a category launcher. Each category owns its check-ins and trend view.
let activeCategoryPage = null;
let categoryChartDays = 7;

function switchPage(page) {
  document.querySelectorAll('.page').forEach(section => section.classList.add('hidden'));
  const target = document.querySelector('#page-' + page);
  if (target) target.classList.remove('hidden');
  document.querySelectorAll('.nav-item').forEach(button =>
    button.classList.toggle('active', button.dataset.page === page || (page === 'category' && button.dataset.page === 'today'))
  );
  document.querySelectorAll('.category-nav-item').forEach(button =>
    button.classList.toggle('active', page === 'category' && button.dataset.openCategory === activeCategoryPage)
  );
  const category = state.categories.find(item => item.id === activeCategoryPage);
  document.querySelector('#crumb').textContent = page === 'category' && category ? category.name :
    ({ today: '今日计划', settings: '设置' }[page] || '今日计划');
}

function renderCategoryNav() {
  const nav = document.querySelector('#category-nav');
  nav.innerHTML = state.categories.map(cat =>
    '<button class="category-nav-item ' + (activeCategoryPage === cat.id ? 'active' : '') +
    '" type="button" data-open-category="' + esc(cat.id) + '"><span>' + esc(cat.icon) +
    '</span><span>' + esc(cat.name) + '</span></button>'
  ).join('');
}

function categoryRecordedCounts(cat, day) {
  const log = state.logs[day] || {};
  if (cat.id === 'sexual') {
    const choices = cat.subs.filter(sub => !sub.hidden && log[cat.id + ':' + sub.id]?.done);
    return { done: choices.length ? 1 : 0, total: 1, missed: 0 };
  }
  const entries = cat.subs.filter(sub => !sub.hidden).map(sub => {
    const entry = log[cat.id + ':' + sub.id];
    return entry?.status || (entry?.done ? 'done' : '');
  });
  return { done: entries.filter(status => status === 'done').length,
    missed: entries.filter(status => status === 'missed').length, total: entries.length };
}

function renderToday() {
  const stats = getTodayStats(today());
  document.querySelector('#nav-count').textContent = stats.done + '/' + stats.total;
  document.querySelector('#progress-label').textContent = '今天完成 ' + stats.done + ' / ' + stats.total + ' 项';
  document.querySelector('#progress-percent').textContent = stats.pct + '%';
  document.querySelector('#progress-fill').style.width = stats.pct + '%';
  document.querySelector('#targets-heading').textContent = '我的目标';
  document.querySelector('#targets-instruction').textContent = '选择一个目标，先完成打卡，再查看它的变化趋势。';
  const grid = document.querySelector('#category-grid');
  if (!state.categories.length) {
    grid.innerHTML = '<div class="empty-state">还没有目标分类，添加一个你想坚持的小目标吧。</div>';
    return;
  }
  grid.innerHTML = state.categories.map(cat => {
    const counts = categoryRecordedCounts(cat, categoryDate(cat.id));
    const countText = cat.id === 'sexual' ? (counts.done ? '已记录' : '尚未记录') :
      counts.done + ' / ' + counts.total + ' 完成';
    const subs = cat.subs.filter(sub => !sub.hidden).slice(0, 3).map(sub =>
      '<span class="goal-preview-item">' + esc(sub.name) + '</span>'
    ).join('');
    return '<button type="button" class="goal-launch-card" data-open-category="' + esc(cat.id) + '">' +
      '<span class="goal-launch-top"><span class="card-icon">' + esc(cat.icon) + '</span><span class="goal-launch-count">' +
      countText + '</span></span><strong>' + esc(cat.name) + '</strong><small>' + esc(cat.goal || '按自己的节奏，完成今天的小目标') +
      '</small><span class="goal-preview">' + (subs || '<span class="goal-preview-item">添加细分计划</span>') +
      '</span><span class="goal-launch-link">查看打卡与趋势 <b>→</b></span></button>';
  }).join('');
}

function renderCategoryPage() {
  const host = document.querySelector('#category-page-content');
  const cat = state.categories.find(item => item.id === activeCategoryPage);
  if (!cat) {
    host.innerHTML = '<div class="empty-state">先从今日计划中选择一个目标。</div>';
    return;
  }
  const date = categoryDate(cat.id);
  const log = dayLog(date);
  const subs = cat.subs.filter(sub => !sub.hidden);
  const counts = categoryRecordedCounts(cat, date);
  const rows = cat.id === 'sexual' ? '' : subs.map(sub => {
    const entry = log[cat.id + ':' + sub.id];
    const status = entry?.status || (entry?.done ? 'done' : '');
    return '<div class="detail-checkin-row"><span>' + esc(sub.name) + '</span><div class="status-actions">' +
      '<button class="status-button success ' + (status === 'done' ? 'active' : '') + '" data-status="done" data-cat="' +
      esc(cat.id) + '" data-sub="' + esc(sub.id) + '" aria-label="完成：' + esc(sub.name) + '">√</button>' +
      '<button class="status-button missed ' + (status === 'missed' ? 'active' : '') + '" data-status="missed" data-cat="' +
      esc(cat.id) + '" data-sub="' + esc(sub.id) + '" aria-label="未完成：' + esc(sub.name) + '">×</button></div>' +
      '<button class="remove-sub" data-remove-sub="' + esc(cat.id) + '" data-sub="' + esc(sub.id) +
      '" aria-label="删除细分：' + esc(sub.name) + '" title="删除此细分">🗑</button></div>';
  }).join('');
  const sexual = cat.id === 'sexual' ? '<div class="sexual-choices detail-sexual"><small>' +
    (date === today() ? '今天' : displayDate(date)) + '的情况 · 可多选</small><div class="choice-list">' +
    subs.map(sub => {
      const active = !!log[cat.id + ':' + sub.id]?.done;
      return '<button type="button" class="choice-chip ' + (active ? 'selected' : '') +
        '" data-sexual-choice="' + esc(sub.id) + '" aria-pressed="' + active + '">' + esc(sub.name) + '</button>';
    }).join('') + '</div></div>' : '';
  const smoke = cat.id === 'smoke' ? '<label class="smoke-entry detail-smoke"><span>' +
    (date === today() ? '今天抽了' : displayDate(date) + '抽了') + '</span><input type="number" min="0" step="1" inputmode="numeric" data-smoke-count aria-label="' +
    displayDate(date) + '抽烟数量" placeholder="支数" value="' + (log.smokeCount ?? '') + '"><span>支</span></label>' : '';
  const checkinHeader = cat.id === 'sexual' ? '今日情况' : '打卡记录';
  host.innerHTML = '<button type="button" class="back-link" data-page="today">← 所有目标</button>' +
    '<header class="category-detail-header"><div class="category-detail-icon">' + esc(cat.icon) +
    '</div><div><div class="eyebrow">YOUR GOAL</div><h1>' + esc(cat.name) + '</h1><p>' +
    esc(cat.goal || '按自己的节奏，完成今天的小目标') + '</p></div></header>' +
    '<section class="detail-panel"><div class="detail-panel-heading"><div><div class="eyebrow">CHECK IN</div><h2>' +
    checkinHeader + '</h2><p>' + (date === today() ? '记录今天的情况；也可以补录最近三天。' : '正在补录 ' + displayDate(date) + ' 的情况。') +
    '</p></div><div class="detail-heading-actions"><button type="button" class="trend-jump" data-scroll-trend>看统计趋势 ↓</button>' + renderBackfillMenu(cat.id, date) +
    (cat.id !== 'sexual' ? '<button class="mini-button" data-add-sub="' + esc(cat.id) + '">＋ 添加细分</button>' : '') +
    '</div></div>' + (cat.id !== 'sexual' ? '<div class="detail-count"><strong>' + counts.done +
      '</strong><span>项完成</span><i>·</i><strong>' + counts.missed + '</strong><span>项未完成</span></div>' : '') +
    smoke + sexual + '<div class="detail-checkin-list">' + rows + (cat.id !== 'sexual' && !subs.length ?
      '<div class="detail-empty">还没有细分计划，添加一个今天容易做到的小步骤。</div>' : '') + '</div></section>' +
    renderCategoryTrend(cat);
  positionCategoryTrend();
}

function renderCategoryTrend(cat) {
  const days = lastNDays(categoryChartDays);
  const subs = cat.subs.filter(sub => !sub.hidden);
  const isChoice = cat.id === 'sexual';
  const isSmoke = cat.id === 'smoke';
  const hasChoice = day => subs.some(sub => {
    const entry = (state.logs[day] || {})[cat.id + ':' + sub.id];
    return entry?.done || entry?.status === 'done';
  });
  const dateHeaders = days.map(day => '<th scope="col">' + esc(displayDate(day)) + '</th>').join('');
  const rows = subs.map(sub => {
    const cells = days.map(day => {
      const entry = (state.logs[day] || {})[cat.id + ':' + sub.id];
      const status = entry?.status || (entry?.done ? 'done' : '');
      let label = '未记录', symbol = '·', style = 'empty';
      if (status === 'done') {
        label = isChoice ? '已选择' : '完成';
        symbol = '✓'; style = 'done';
      } else if (status === 'missed') {
        label = '未完成'; symbol = '×'; style = 'missed';
      } else if (isChoice && hasChoice(day)) {
        label = '未选择'; symbol = '—'; style = 'unselected';
      }
      const description = displayDate(day) + '，' + sub.name + '，' + label;
      return '<td><span class="series-cell ' + style + '" title="' + esc(description) +
        '" aria-label="' + esc(description) + '">' + symbol + '</span></td>';
    }).join('');
    return '<tr><th scope="row">' + esc(sub.name) + '</th>' + cells + '</tr>';
  }).join('');
  let smokeRow = '';
  if (isSmoke) {
    const counts = days.map(day => {
      const value = (state.logs[day] || {}).smokeCount;
      return value === undefined || value === null || value === '' ? null : Number(value);
    });
    const max = Math.max(1, ...counts.filter(value => value !== null && Number.isFinite(value)));
    smokeRow = '<tr><th scope="row">吸烟支数</th>' + counts.map((value, i) => {
      if (value === null || !Number.isFinite(value)) return '<td><span class="series-cell empty">·</span></td>';
      const height = value === 0 ? 2 : Math.max(4, value / max * 32);
      return '<td><span class="series-number" title="' + esc(displayDate(days[i]) + '：' + value + ' 支') +
        '"><b>' + value + '</b><i style="height:' + height + 'px"></i></span></td>';
    }).join('') + '</tr>';
  }
  return '<section class="detail-panel trend-panel" id="category-trend-panel">' +
    '<div class="detail-panel-heading"><div><div class="eyebrow">PROGRESS</div><h2>统计趋势</h2>' +
    '<p>每行对应一个细分项目，每列对应一天。' + (isChoice ? '勾选的情况会分别显示。' : '查看每天各项的完成情况。') +
    '</p></div><div class="range-switch category-range">' + [7, 15, 30].map(range =>
      '<button type="button" data-category-range="' + range + '" class="' + (categoryChartDays === range ? 'selected' : '') +
      '">' + (range === 15 ? '半个月' : range + ' 天') + '</button>'
    ).join('') + '</div></div>' +
    (rows || smokeRow ? '<div class="series-scroll" tabindex="0" aria-label="按日期和细分项目统计">' +
      '<table class="series-table"><thead><tr><th scope="col">项目</th>' + dateHeaders +
      '</tr></thead><tbody>' + smokeRow + rows + '</tbody></table></div>' :
      '<div class="detail-empty">添加细分项目后，这里会显示每日趋势。</div>') +
    '<div class="trend-legend series-legend"><span><i class="series-cell done">✓</i>' + (isChoice ? '已选择' : '完成') +
    '</span><span><i class="series-cell missed">×</i>未完成</span><span><i class="series-cell empty">·</i>未记录</span>' +
    (isChoice ? '<span><i class="series-cell unselected">—</i>未选择</span>' : '') +
    '</div><p class="series-help">日期较多时可左右滑动查看。</p></section>';
}

function positionCategoryTrend() {
  const scroller = document.querySelector('#category-trend-panel .series-scroll');
  if (scroller) scroller.scrollLeft = scroller.scrollWidth;
}
function render() {
  prepareFeatureData();
  renderDate();
  renderDayTools();
  renderToday();
  renderCategoryNav();
  renderCategoryPage();
  renderManage();
  const visible = document.querySelector('.page:not(.hidden)');
  if (!visible) switchPage('today');
  else if (visible.id === 'page-category') switchPage('category');
}

document.addEventListener('click', event => {
  const categoryButton = event.target.closest('[data-open-category]');
  if (categoryButton) {
    activeCategoryPage = categoryButton.dataset.openCategory;
    switchPage('category');
    renderCategoryPage();
    return;
  }
  const range = event.target.closest('[data-category-range]');
  if (range) {
    categoryChartDays = Number(range.dataset.categoryRange);
    const cat = state.categories.find(item => item.id === activeCategoryPage);
    const panel = document.querySelector('#category-trend-panel');
    if (cat && panel) {
      panel.outerHTML = renderCategoryTrend(cat);
      positionCategoryTrend();
    }
    return;
  }
  if (event.target.closest('[data-scroll-trend]')) {
    document.querySelector('#category-trend-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
});

if (!localStorage.getItem(VAULT_KEY)) render();



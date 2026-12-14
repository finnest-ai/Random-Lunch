const startBtn = document.getElementById('start-btn');
const namesInput = document.getElementById('names-input');
const groupSizeInput = document.getElementById('group-size');
const gameContainer = document.getElementById('game-container');
const canvas = document.getElementById('ladder-canvas');
const ctx = canvas.getContext('2d');
const resultsOverlay = document.getElementById('results-overlay');
const groupList = document.getElementById('group-list');
const closeResultsBtn = document.getElementById('close-results');

// New UI elements
const newNameInput = document.getElementById('new-name-input');
const addNameBtn = document.getElementById('add-name-btn');
const clearNamesBtn = document.getElementById('clear-names-btn');
const nameTagsContainer = document.getElementById('name-tags');
const inactiveTagsContainer = document.getElementById('inactive-tags');
const importBtn = document.getElementById('import-btn');
const slackWebhookInput = document.getElementById('slack-webhook-input');
const sendSlackBtn = document.getElementById('send-slack-btn');

// Food category UI elements
const newFoodInput = document.getElementById('new-food-input');
const addFoodBtn = document.getElementById('add-food-btn');
const foodTagsContainer = document.getElementById('food-tags');
const spinFoodBtn = document.getElementById('spin-food-btn');

// Pot & history UI elements
const newPotInput = document.getElementById('new-pot-input');
const addPotBtn = document.getElementById('add-pot-btn');
const potBoard = document.getElementById('pot-board');
const historyLookbackInput = document.getElementById('history-lookback');
const historyList = document.getElementById('history-list');
const historyImportInput = document.getElementById('history-import-input');
const historyImportBtn = document.getElementById('history-import-btn');
const constraintSummary = document.getElementById('constraint-summary');
const recordResultBtn = document.getElementById('record-result-btn');

const DEFAULT_FOOD_CATEGORIES = ['한식', '일식', '중식', '아시아식', '양식'];

const POT_COLORS = ['#f59e0b', '#10b981', '#ec4899', '#06b6d4', '#8b5cf6', '#ef4444', '#84cc16', '#f472b6'];
const MAX_HISTORY = 20;

let pots = []; // Pot names, e.g. ['포트 1', '포트 2']
let potAssignments = {}; // name -> pot name
let lunchHistory = []; // [{ id, date, groups: [[names]] }], newest first
let historyLookback = 1;
let currentResultRecorded = false;
let editingHistoryId = null;

let names = []; // Current list of people for the game
let inactiveNames = []; // Benched people not in current game
let foodCategories = [...DEFAULT_FOOD_CATEGORIES];
let groupSize = 4;
let groupSlots = []; // Assigned group for each bottom rail
let ladder = [];
let paths = []; // Maps start index to end index
let isAnimating = false;
let isRouletteSpinning = false;
let currentGroups = []; // Store current results for Slack
let currentFoodResults = []; // Store food results for Slack

// Config colors
const COLORS = [
  '#4f46e5', '#ec4899', '#06b6d4', '#f59e0b', 
  '#10b981', '#8b5cf6', '#ef4444', '#f472b6'
];

// Load names and slack webhook from localStorage on init
document.addEventListener('DOMContentLoaded', () => {
    const savedNames = localStorage.getItem('lunch_ladder_names');
    if (savedNames) {
        const persistedNames = JSON.parse(savedNames);
        names = persistedNames;
    }
    const savedInactiveNames = localStorage.getItem('lunch_ladder_inactive_names');
    if (savedInactiveNames) {
        inactiveNames = JSON.parse(savedInactiveNames);
    }
    pots = JSON.parse(localStorage.getItem('lunch_ladder_pots') || '[]');
    potAssignments = JSON.parse(localStorage.getItem('lunch_ladder_pot_assignments') || '{}');
    lunchHistory = JSON.parse(localStorage.getItem('lunch_ladder_history') || '[]');
    const savedLookback = localStorage.getItem('lunch_ladder_history_lookback');
    if (savedLookback !== null) historyLookback = parseInt(savedLookback) || 0;
    historyLookbackInput.value = historyLookback;
    // Render after loading everything
    renderTags();
    renderHistory();
    const savedFoods = localStorage.getItem('lunch_ladder_foods');
    if (savedFoods) {
        foodCategories = JSON.parse(savedFoods);
    }
    renderFoodTags();
    const savedSlack = localStorage.getItem('lunch_ladder_slack_url');
    if (savedSlack) {
        slackWebhookInput.value = savedSlack;
    }
});

function saveToStorage() {
    localStorage.setItem('lunch_ladder_names', JSON.stringify(names));
    localStorage.setItem('lunch_ladder_inactive_names', JSON.stringify(inactiveNames));
    localStorage.setItem('lunch_ladder_pots', JSON.stringify(pots));
    localStorage.setItem('lunch_ladder_pot_assignments', JSON.stringify(potAssignments));
}

function saveHistoryToStorage() {
    localStorage.setItem('lunch_ladder_history', JSON.stringify(lunchHistory));
    localStorage.setItem('lunch_ladder_history_lookback', String(historyLookback));
}

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function potColor(potName) {
    const idx = pots.indexOf(potName);
    return idx >= 0 ? POT_COLORS[idx % POT_COLORS.length] : null;
}

function buildNameTag(name, index, type) {
    const tag = document.createElement('div');
    tag.className = type === 'active' ? 'name-tag' : 'name-tag inactive-tag';
    tag.draggable = true;
    tag.dataset.dragName = name;
    const color = potColor(potAssignments[name]);
    if (color) tag.style.borderLeft = `4px solid ${color}`;
    tag.innerHTML = `
        <span>${escapeHtml(name)}</span>
        <div class="remove-tag" data-type="${type}" data-index="${index}">×</div>
    `;
    return tag;
}

function potChipHtml(name, benched = false) {
    return `<span class="pot-member${benched ? ' benched' : ''}" draggable="true" data-drag-name="${escapeHtml(name)}">${escapeHtml(name)}</span>`;
}

function getNumGroups() {
    const size = parseInt(groupSizeInput.value) || 4;
    return new Set(calculateGroupSlots(names.length, size)).size;
}

function renderPotBoard() {
    potBoard.innerHTML = '';
    if (pots.length === 0) {
        potBoard.innerHTML = `<div class="sub-label no-mb">포트가 없습니다. 포트를 추가하면 같은 포트 사람끼리는 같은 조가 되지 않아요.</div>`;
        return;
    }
    const numGroups = getNumGroups();

    // Drop zone for people without a pot
    const unassigned = names.filter(n => !pots.includes(potAssignments[n]));
    const unassignedCard = document.createElement('div');
    unassignedCard.className = 'pot-card pot-unassigned';
    unassignedCard.dataset.dropPot = '-1';
    unassignedCard.innerHTML = `
        <div class="pot-header">
            <strong>미배정</strong>
            <span class="pot-count">${unassigned.length}명</span>
        </div>
        <div class="pot-members">
            ${unassigned.map(n => potChipHtml(n)).join('') || '<span class="sub-label no-mb">모두 배정됨 🎉</span>'}
        </div>
    `;
    potBoard.appendChild(unassignedCard);

    pots.forEach((pot, i) => {
        const members = names.filter(n => potAssignments[n] === pot);
        const benched = inactiveNames.filter(n => potAssignments[n] === pot);
        const over = numGroups > 0 && members.length > numGroups;
        const card = document.createElement('div');
        card.className = 'pot-card' + (over ? ' pot-over' : '');
        card.dataset.dropPot = String(i);
        card.style.borderTopColor = POT_COLORS[i % POT_COLORS.length];
        card.innerHTML = `
            <div class="pot-header">
                <strong>${escapeHtml(pot)}</strong>
                <span class="pot-count">${members.length} / ${numGroups}조</span>
                <div class="remove-tag" data-pot-index="${i}" title="포트 삭제">×</div>
            </div>
            <div class="pot-members">
                ${members.map(n => potChipHtml(n)).join('') || '<span class="sub-label no-mb">여기로 드래그하세요</span>'}
                ${benched.map(n => potChipHtml(n, true)).join('')}
            </div>
            ${over ? '<div class="pot-warning">⚠️ 조 개수보다 많아서 일부는 같은 조가 될 수 있어요</div>' : ''}
        `;
        potBoard.appendChild(card);
    });
}

function addPot() {
    const val = newPotInput.value.trim();
    if (val && !pots.includes(val)) {
        pots.push(val);
        saveToStorage();
        renderTags();
    }
    newPotInput.value = '';
}

addPotBtn.addEventListener('click', addPot);
newPotInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') addPot();
});

potBoard.addEventListener('click', (e) => {
    if (!e.target.classList.contains('remove-tag')) return;
    const index = parseInt(e.target.dataset.potIndex);
    const pot = pots[index];
    if (!confirm(`'${pot}' 포트를 삭제할까요? (소속 인원은 '포트 없음'이 됩니다)`)) return;
    pots.splice(index, 1);
    Object.keys(potAssignments).forEach(n => {
        if (potAssignments[n] === pot) delete potAssignments[n];
    });
    saveToStorage();
    renderTags();
});

// ─── Drag & drop people into pots ─────────────────────────────────────
function setPot(name, potIndex) {
    if (potIndex >= 0 && pots[potIndex]) potAssignments[name] = pots[potIndex];
    else delete potAssignments[name];
    saveToStorage();
    renderTags();
}

document.addEventListener('dragstart', (e) => {
    const el = e.target.closest?.('[data-drag-name]');
    if (!el) return;
    e.dataTransfer.setData('text/plain', el.dataset.dragName);
    e.dataTransfer.effectAllowed = 'move';
    el.classList.add('dragging');
    if (pots.length > 0) potBoard.classList.add('drag-active');
});

// The dragged chip may be re-rendered away on drop (so its dragend never bubbles), hence cleanup on drop too
function clearDragState() {
    document.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
    potBoard.classList.remove('drag-active');
    potBoard.querySelectorAll('.drop-hover').forEach(c => c.classList.remove('drop-hover'));
}

document.addEventListener('dragend', clearDragState);
document.addEventListener('drop', clearDragState);

potBoard.addEventListener('dragover', (e) => {
    const card = e.target.closest('[data-drop-pot]');
    if (!card) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    potBoard.querySelectorAll('.drop-hover').forEach(c => c !== card && c.classList.remove('drop-hover'));
    card.classList.add('drop-hover');
});

potBoard.addEventListener('dragleave', (e) => {
    const card = e.target.closest('[data-drop-pot]');
    if (card && !card.contains(e.relatedTarget)) card.classList.remove('drop-hover');
});

potBoard.addEventListener('drop', (e) => {
    const card = e.target.closest('[data-drop-pot]');
    if (!card) return;
    e.preventDefault();
    clearDragState();
    const name = e.dataTransfer.getData('text/plain');
    if (!name || (!names.includes(name) && !inactiveNames.includes(name))) return;
    setPot(name, parseInt(card.dataset.dropPot));
});

groupSizeInput.addEventListener('input', renderPotBoard);

function saveFoodsToStorage() {
    localStorage.setItem('lunch_ladder_foods', JSON.stringify(foodCategories));
}

slackWebhookInput.addEventListener('change', () => {
    localStorage.setItem('lunch_ladder_slack_url', slackWebhookInput.value.trim());
});

function renderTags() {
    nameTagsContainer.innerHTML = '';
    names.forEach((name, index) => {
        nameTagsContainer.appendChild(buildNameTag(name, index, 'active'));
    });

    inactiveTagsContainer.innerHTML = '';
    inactiveNames.forEach((name, index) => {
        inactiveTagsContainer.appendChild(buildNameTag(name, index, 'inactive'));
    });
    renderPotBoard();
}

// Add via input
function addName() {
    const val = newNameInput.value.trim();
    if (val && !names.includes(val) && !inactiveNames.includes(val)) {
        names.push(val);
        newNameInput.value = '';
        saveToStorage();
        renderTags();
    } else if (val) {
        newNameInput.value = '';
    }
}

addNameBtn.addEventListener('click', addName);
newNameInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') addName();
});

clearNamesBtn.addEventListener('click', () => {
    if ((names.length > 0 || inactiveNames.length > 0) && confirm('정말로 모든 참여자를 삭제하시겠습니까?')) {
        names = [];
        inactiveNames = [];
        potAssignments = {};
        saveToStorage();
        renderTags();
    }
});

function handleTagClick(e, type) {
    if (e.target.classList.contains('remove-tag')) {
        const index = parseInt(e.target.dataset.index);
        const [removed] = type === 'active' ? names.splice(index, 1) : inactiveNames.splice(index, 1);
        delete potAssignments[removed];
        saveToStorage();
        renderTags();
        return;
    }

    const tag = e.target.closest('.name-tag');
    if (tag) {
        const removeBtn = tag.querySelector('.remove-tag');
        if (removeBtn) {
            const index = parseInt(removeBtn.dataset.index);
            if (type === 'active') {
                const [movedName] = names.splice(index, 1);
                inactiveNames.push(movedName);
            } else {
                const [movedName] = inactiveNames.splice(index, 1);
                names.push(movedName);
            }
            saveToStorage();
            renderTags();
        }
    }
}

nameTagsContainer.addEventListener('click', (e) => handleTagClick(e, 'active'));
inactiveTagsContainer.addEventListener('click', (e) => handleTagClick(e, 'inactive'));
// Bulk Import
importBtn.addEventListener('click', () => {
    const val = namesInput.value.trim();
    if (val) {
        const newNames = val.split(/[,\n]/).map(n => n.trim()).filter(n => n.length > 0);
        newNames.forEach(n => {
            if (!names.includes(n) && !inactiveNames.includes(n)) {
                names.push(n);
            }
        });
        namesInput.value = '';
        saveToStorage();
        renderTags();
    }
});

// ─── Food Category Management ─────────────────────────────────────────
function renderFoodTags() {
    foodTagsContainer.innerHTML = '';
    foodCategories.forEach((food, index) => {
        const tag = document.createElement('div');
        tag.className = 'name-tag food-tag';
        tag.innerHTML = `
            <span>${food}</span>
            <div class="remove-tag" data-food-index="${index}">×</div>
        `;
        foodTagsContainer.appendChild(tag);
    });
}

function addFood() {
    const val = newFoodInput.value.trim();
    if (val && !foodCategories.includes(val)) {
        foodCategories.push(val);
        newFoodInput.value = '';
        saveFoodsToStorage();
        renderFoodTags();
    }
}

addFoodBtn.addEventListener('click', addFood);
newFoodInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') addFood();
});

foodTagsContainer.addEventListener('click', (e) => {
    if (e.target.classList.contains('remove-tag')) {
        const index = parseInt(e.target.dataset.foodIndex);
        foodCategories.splice(index, 1);
        saveFoodsToStorage();
        renderFoodTags();
    }
});

// ─── Lunch History (#밥) ──────────────────────────────────────────────
function formatDate(iso) {
    const d = new Date(iso);
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    return `${d.getMonth() + 1}/${d.getDate()} (${days[d.getDay()]})`;
}

function addHistoryEntry(groups, date = new Date().toISOString()) {
    const cleaned = groups.map(g => g.filter(Boolean)).filter(g => g.length > 0);
    if (cleaned.length === 0) return false;
    lunchHistory.unshift({ id: Date.now() + Math.random().toString(36).slice(2, 6), date, groups: cleaned });
    lunchHistory = lunchHistory.slice(0, MAX_HISTORY);
    saveHistoryToStorage();
    renderHistory();
    return true;
}

function renderHistory() {
    historyList.innerHTML = '';
    if (lunchHistory.length === 0) {
        historyList.innerHTML = `<div class="sub-label no-mb">아직 기록이 없어요. 결과를 슬랙으로 보내거나 '기록만 하기'를 누르면 저장됩니다.</div>`;
        return;
    }
    lunchHistory.forEach((entry, i) => {
        const inUse = i < historyLookback;
        const row = document.createElement('div');
        row.className = 'history-entry' + (inUse ? ' in-use' : '');

        if (entry.id === editingHistoryId) {
            row.classList.add('editing');
            row.innerHTML = `
                <div class="history-head">
                    <input type="date" class="history-date-input" value="${toDateInputValue(entry.date)}">
                    <span class="sub-label no-mb">한 줄에 한 조, 이름은 쉼표로 구분</span>
                </div>
                <textarea class="history-edit-input">${escapeHtml(entry.groups.map(g => g.join(', ')).join('\n'))}</textarea>
                <div class="history-edit-actions">
                    <button class="mini-btn" data-history-action="save" data-history-id="${entry.id}">저장</button>
                    <button class="mini-btn secondary-btn" data-history-action="cancel">취소</button>
                </div>
            `;
            historyList.appendChild(row);
            return;
        }

        row.innerHTML = `
            <div class="history-head">
                <strong>${formatDate(entry.date)}</strong>
                ${inUse ? '<span class="history-badge">제외 적용 중</span>' : ''}
                ${entry.edited ? '<span class="history-edited">수정됨</span>' : ''}
                <button class="history-edit-btn" data-history-action="edit" data-history-id="${entry.id}">수정</button>
                <div class="remove-tag" data-history-id="${entry.id}" title="기록 삭제">×</div>
            </div>
            <div class="history-groups">
                ${entry.groups.map((g, gi) => `<span class="history-group"><b>G${gi + 1}</b> ${g.map(escapeHtml).join(', ')}</span>`).join('')}
            </div>
        `;
        historyList.appendChild(row);
    });
}

function toDateInputValue(iso) {
    const d = new Date(iso);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function saveHistoryEdit(id, row) {
    const entry = lunchHistory.find(h => h.id === id);
    if (!entry) return;
    const groups = row.querySelector('.history-edit-input').value
        .split(/\r?\n/)
        .map(line => line.replace(/^\s*(그룹\s*\d+|G\d+)\s*[:：\-—]?\s*/i, ''))
        .map(line => line.split(/[,，]/).map(n => n.trim()).filter(Boolean))
        .filter(g => g.length > 0);
    if (groups.length === 0) {
        alert('조가 하나도 없어요. 기록을 지우려면 × 버튼을 눌러 주세요.');
        return;
    }

    const all = groups.flat();
    const dupes = [...new Set(all.filter((n, i) => all.indexOf(n) !== i))];
    const known = new Set([...names, ...inactiveNames]);
    const unknown = [...new Set(all.filter(n => !known.has(n)))];
    const warnings = [];
    if (dupes.length) warnings.push(`두 번 이상 들어간 이름: ${dupes.join(', ')}`);
    if (unknown.length) warnings.push(`참여자 목록에 없는 이름: ${unknown.join(', ')}`);
    if (warnings.length && !confirm(`⚠️ ${warnings.join('\n⚠️ ')}\n\n그래도 저장할까요?`)) return;

    const dateVal = row.querySelector('.history-date-input').value;
    if (dateVal) {
        const [y, m, d] = dateVal.split('-').map(Number);
        const old = new Date(entry.date);
        entry.date = new Date(y, m - 1, d, old.getHours(), old.getMinutes()).toISOString();
    }
    entry.groups = groups;
    entry.edited = true;
    // Keep newest first in case the date changed
    lunchHistory.sort((a, b) => new Date(b.date) - new Date(a.date));
    editingHistoryId = null;
    saveHistoryToStorage();
    renderHistory();
}

historyList.addEventListener('click', (e) => {
    const action = e.target.dataset.historyAction;
    if (action === 'edit') {
        editingHistoryId = e.target.dataset.historyId;
        renderHistory();
        historyList.querySelector('.history-edit-input')?.focus();
        return;
    }
    if (action === 'cancel') {
        editingHistoryId = null;
        renderHistory();
        return;
    }
    if (action === 'save') {
        saveHistoryEdit(e.target.dataset.historyId, e.target.closest('.history-entry'));
        return;
    }
    if (!e.target.classList.contains('remove-tag')) return;
    const id = e.target.dataset.historyId;
    if (!confirm('이 기록을 삭제할까요?')) return;
    lunchHistory = lunchHistory.filter(h => h.id !== id);
    saveHistoryToStorage();
    renderHistory();
});

historyLookbackInput.addEventListener('change', () => {
    historyLookback = Math.max(0, parseInt(historyLookbackInput.value) || 0);
    historyLookbackInput.value = historyLookback;
    saveHistoryToStorage();
    renderHistory();
});

// Parse a result message copied from the Slack #밥 channel.
// Lines containing "그룹 N" start a new group; other lines are comma-separated names.
function parseSlackResult(text) {
    const known = new Set([...names, ...inactiveNames]);
    const groups = [];
    let current = null;
    text.split(/\r?\n/).forEach(rawLine => {
        const line = rawLine.replace(/\*/g, '').trim();
        if (!line) return;
        if (/그룹\s*\d+/.test(line)) {
            current = [];
            groups.push(current);
            return;
        }
        if (!current) return; // header lines before the first group
        line.split(/[,，]/).map(n => n.trim()).filter(Boolean).forEach(n => current.push(n));
    });
    const unknown = groups.flat().filter(n => !known.has(n));
    return { groups: groups.filter(g => g.length > 0), unknown };
}

historyImportBtn.addEventListener('click', () => {
    const text = historyImportInput.value.trim();
    if (!text) return;
    const { groups, unknown } = parseSlackResult(text);
    if (groups.length === 0) {
        alert("'그룹 1', '그룹 2' 형식의 줄을 찾지 못했어요. 슬랙 결과 메시지를 그대로 붙여넣어 주세요.");
        return;
    }
    const preview = groups.map((g, i) => `그룹 ${i + 1}: ${g.join(', ')}`).join('\n');
    const warn = unknown.length ? `\n\n⚠️ 참여자 목록에 없는 이름: ${unknown.join(', ')}` : '';
    if (!confirm(`아래 내용으로 기록을 추가할까요?\n\n${preview}${warn}`)) return;
    addHistoryEntry(groups);
    historyImportInput.value = '';
});

function recordCurrentResult() {
    if (currentResultRecorded) return false;
    if (addHistoryEntry(currentGroups)) {
        currentResultRecorded = true;
        recordResultBtn.disabled = true;
        recordResultBtn.textContent = '✅ 기록됨';
        return true;
    }
    return false;
}

recordResultBtn.addEventListener('click', () => {
    if (recordCurrentResult()) alert('이번 결과를 기록했어요. 다음 추첨에서 같은 조였던 사람끼리는 피합니다.');
});

// ─── Constrained Group Assignment ─────────────────────────────────────
// Weights: being in the same pot is a near-hard constraint; recent lunch partners are a strong preference.
const POT_PENALTY = 1000;
const HISTORY_PENALTY = 10;

function pairKey(a, b) {
    return a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
}

function buildPairPenalties(people) {
    const penalties = new Map();
    const add = (a, b, w) => penalties.set(pairKey(a, b), (penalties.get(pairKey(a, b)) || 0) + w);

    for (let i = 0; i < people.length; i++) {
        for (let j = i + 1; j < people.length; j++) {
            const pa = potAssignments[people[i]];
            if (pa && pots.includes(pa) && pa === potAssignments[people[j]]) add(people[i], people[j], POT_PENALTY);
        }
    }

    const present = new Set(people);
    lunchHistory.slice(0, historyLookback).forEach((entry, age) => {
        // More recent lunches weigh a bit more
        const w = HISTORY_PENALTY * (historyLookback - age);
        entry.groups.forEach(g => {
            const members = g.filter(n => present.has(n));
            for (let i = 0; i < members.length; i++) {
                for (let j = i + 1; j < members.length; j++) add(members[i], members[j], w);
            }
        });
    });
    return penalties;
}

function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

// Returns groups (arrays of names) with sizes matching `sizes`, minimising pair penalties.
function assignGroups(people, sizes) {
    const penalties = buildPairPenalties(people);
    const pen = (a, b) => penalties.get(pairKey(a, b)) || 0;
    const costWith = (person, group) => group.reduce((s, m) => s + pen(person, m), 0);
    const totalCost = groups => groups.reduce((s, g) => {
        for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) s += pen(g[i], g[j]);
        return s;
    }, 0);

    // World-cup style draw order: biggest pots first, then everyone else
    const potSize = p => people.filter(n => potAssignments[n] === p).length;
    let best = null;
    let bestCost = Infinity;

    for (let attempt = 0; attempt < 200 && bestCost > 0; attempt++) {
        const order = shuffle(people).sort((a, b) => {
            const pa = potAssignments[a], pb = potAssignments[b];
            return (pb ? potSize(pb) : 0) - (pa ? potSize(pa) : 0);
        });
        const groups = sizes.map(() => []);
        order.forEach(person => {
            const open = shuffle(groups.map((g, i) => i).filter(i => groups[i].length < sizes[i]));
            let pick = open[0], pickCost = Infinity;
            open.forEach(i => {
                const c = costWith(person, groups[i]);
                // prefer emptier groups on ties so pots spread evenly
                if (c < pickCost || (c === pickCost && groups[i].length < groups[pick].length)) {
                    pick = i; pickCost = c;
                }
            });
            groups[pick].push(person);
        });

        // Local search: swap people between groups while it reduces cost
        let improved = true;
        while (improved) {
            improved = false;
            for (let g1 = 0; g1 < groups.length; g1++) {
                for (let g2 = g1 + 1; g2 < groups.length; g2++) {
                    for (let i = 0; i < groups[g1].length; i++) {
                        for (let j = 0; j < groups[g2].length; j++) {
                            const a = groups[g1][i], b = groups[g2][j];
                            const restA = groups[g1].filter((_, k) => k !== i);
                            const restB = groups[g2].filter((_, k) => k !== j);
                            const delta = (costWith(b, restA) + costWith(a, restB)) - (costWith(a, restA) + costWith(b, restB));
                            if (delta < 0) {
                                groups[g1][i] = b;
                                groups[g2][j] = a;
                                improved = true;
                            }
                        }
                    }
                }
            }
        }

        const c = totalCost(groups);
        if (c < bestCost) {
            bestCost = c;
            best = groups.map(g => [...g]);
        }
    }
    return best;
}

// Lists pairs in the final groups that break a rule, for the results modal
function findViolations(groups) {
    const recent = new Set();
    lunchHistory.slice(0, historyLookback).forEach(entry => entry.groups.forEach(g => {
        for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) recent.add(pairKey(g[i], g[j]));
    }));
    const potClashes = [], repeats = [];
    groups.forEach(g => {
        for (let i = 0; i < g.length; i++) {
            for (let j = i + 1; j < g.length; j++) {
                const a = g[i], b = g[j];
                const pa = potAssignments[a];
                if (pa && pots.includes(pa) && pa === potAssignments[b]) potClashes.push(`${a} · ${b} (${pa})`);
                if (recent.has(pairKey(a, b))) repeats.push(`${a} · ${b}`);
            }
        }
    });
    return { potClashes, repeats };
}

startBtn.addEventListener('click', () => {
    if (isAnimating) return;
    
    if (names.length < 2) {
        alert('사다리를 생성하려면 최소 2명의 참가자가 필요합니다.');
        return;
    }

    groupSize = parseInt(groupSizeInput.value) || 4;

    const numGroups = new Set(calculateGroupSlots(names.length, groupSize)).size;
    const overfull = pots
        .map(p => ({ p, count: names.filter(n => potAssignments[n] === p).length }))
        .filter(({ count }) => count > numGroups);
    if (overfull.length > 0) {
        const list = overfull.map(({ p, count }) => `${p}: ${count}명`).join(', ');
        if (!confirm(`조가 ${numGroups}개인데 인원이 더 많은 포트가 있어요 (${list}).\n이 포트는 일부가 같은 조가 될 수밖에 없어요. 계속할까요?`)) return;
    }

    // SHUFFLE only for the game run, don't overwrite the persistent 'names' list
    // Actually, ladder logic relies on index. We'll use a local 'playNames' for the labels.
    // wait, drawLadder uses 'names'. Let's temporarily swap.
    const originalNames = [...names];
    names = names.sort(() => Math.random() - 0.5);
    
    initLadder();
    gameContainer.style.display = 'block';
    gameContainer.scrollIntoView({ behavior: 'smooth' });
    
    runLadderAnimation().then(() => {
        // Keep names as they are (shuffled) because results modal uses the global 'names' array
    });
});

function initLadder() {
    const numRails = names.length;
    const numSteps = 15; // Vertical complexity
    
    const padding = 40;
    const railSpacing = Math.max(50, Math.min(80, (window.innerWidth * 0.85) / numRails));
    canvas.width = (numRails - 1) * railSpacing + (padding * 2);
    canvas.height = numSteps * 35 + (padding * 4);
    
    ladder = [];
    for (let s = 0; s < numSteps; s++) {
        const row = [];
        for (let r = 0; r < numRails - 1; r++) {
            if (Math.random() > 0.6 && (r === 0 || !row[r-1])) {
                row.push(true);
            } else {
                row.push(false);
            }
        }
        ladder.push(row);
    }

    paths = [];
    for (let i = 0; i < numRails; i++) {
        let currentCol = i;
        for (let s = 0; s < numSteps; s++) {
            if (currentCol > 0 && ladder[s][currentCol - 1]) {
                currentCol--;
            } else if (currentCol < numRails - 1 && ladder[s][currentCol]) {
                currentCol++;
            }
        }
        paths.push(currentCol);
    }

    // Decide groups first (pots + recent lunch partners), then label the bottom
    // rails so that each person's ladder path lands on their assigned group.
    const slots = calculateGroupSlots(names.length, groupSize);
    const sizes = [];
    slots.forEach(g => { sizes[g - 1] = (sizes[g - 1] || 0) + 1; });
    const groups = shuffle(assignGroups(names, sizes)); // shuffle so group numbers stay random
    const groupOf = {};
    groups.forEach((g, i) => g.forEach(n => { groupOf[n] = i + 1; }));

    groupSlots = new Array(numRails);
    names.forEach((name, i) => { groupSlots[paths[i]] = groupOf[name]; });
}

function calculateGroupSlots(total, size) {
    const targetSize = Math.max(2, parseInt(size) || 4);
    const numGroups = Math.floor(total / targetSize);
    const leftover = total % targetSize;
    
    let groupCounts = [];
    for (let i = 0; i < numGroups; i++) {
        groupCounts[i] = targetSize;
    }
    
    if (leftover > 0) {
        if (leftover <= 2 && numGroups > 0) {
            for (let i = 0; i < leftover; i++) {
                groupCounts[i % numGroups]++;
            }
        } else {
            groupCounts.push(leftover);
        }
    }
    
    let slots = [];
    groupCounts.forEach((count, i) => {
        for (let c = 0; c < count; c++) {
            slots.push(i + 1);
        }
    });
    return slots;
}

async function runLadderAnimation() {
    isAnimating = true;
    drawLadder(false);
    const animPromises = names.map((name, i) => animatePath(i, COLORS[i % COLORS.length]));
    await Promise.all(animPromises);
    setTimeout(() => {
        showResults();
        isAnimating = false;
    }, 800);
}

function drawLadder(showPaths = false) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const numRails = names.length;
    const numSteps = ladder.length;
    const railSpacing = (canvas.width - 80) / (numRails - 1);
    const startX = 40;
    const startY = 60;
    const stepH = 35;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';

    ctx.font = 'bold 11px Outfit';
    ctx.fillStyle = 'white';
    ctx.textAlign = 'center';

    for (let i = 0; i < numRails; i++) {
        const x = startX + i * railSpacing;
        ctx.beginPath();
        ctx.moveTo(x, startY);
        ctx.lineTo(x, startY + numSteps * stepH);
        ctx.stroke();
        ctx.fillText(names[i], x, startY - 15);
        ctx.fillStyle = '#6e8cfa';
        ctx.fillText(`G${groupSlots[i]}`, x, startY + numSteps * stepH + 25);
        ctx.fillStyle = 'white';
    }

    for (let s = 0; s < numSteps; s++) {
        const y = startY + (s + 0.5) * stepH;
        for (let r = 0; r < numRails - 1; r++) {
            if (ladder[s][r]) {
                ctx.beginPath();
                ctx.moveTo(startX + r * railSpacing, y);
                ctx.lineTo(startX + (r + 1) * railSpacing, y);
                ctx.stroke();
            }
        }
    }
}

function animatePath(startIndex, color) {
    return new Promise(resolve => {
        const numRails = names.length;
        const numSteps = ladder.length;
        const railSpacing = (canvas.width - 80) / (numRails - 1);
        const startX = 40;
        const startY = 60;
        const stepH = 35;

        const pathPoints = [];
        let cCol = startIndex;
        pathPoints.push({x: startX + cCol * railSpacing, y: startY});

        for(let s=0; s<numSteps; s++) {
            const midY = startY + (s + 0.5) * stepH;
            pathPoints.push({x: startX + cCol * railSpacing, y: midY});
            if (cCol > 0 && ladder[s][cCol-1]) {
                cCol--;
                pathPoints.push({x: startX + cCol * railSpacing, y: midY});
            } else if (cCol < numRails - 1 && ladder[s][cCol]) {
                cCol++;
                pathPoints.push({x: startX + cCol * railSpacing, y: midY});
            }
            pathPoints.push({x: startX + cCol * railSpacing, y: startY + (s + 1) * stepH});
        }

        let pIdx = 0;
        const drawSegment = () => {
            if (pIdx >= pathPoints.length - 1) {
                const endCol = paths[startIndex];
                const groupNum = groupSlots[endCol];
                ctx.fillStyle = color;
                ctx.font = 'bold 16px Outfit';
                ctx.fillText(groupNum, pathPoints[pIdx].x, pathPoints[pIdx].y + 20);
                resolve();
                return;
            }
            const p1 = pathPoints[pIdx];
            const p2 = pathPoints[pIdx + 1];
            ctx.beginPath();
            ctx.strokeStyle = color;
            ctx.lineWidth = 3;
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
            pIdx++;
            setTimeout(drawSegment, 240);
        };
        drawSegment();
    });
}

function showResults() {
    currentGroups = [];
    currentFoodResults = [];
    names.forEach((name, i) => {
        const endCol = paths[i];
        const groupNum = groupSlots[endCol];
        if (!currentGroups[groupNum - 1]) currentGroups[groupNum - 1] = [];
        currentGroups[groupNum - 1].push(name);
    });

    groupList.innerHTML = '';
    currentGroups.forEach((group, i) => {
        const card = document.createElement('div');
        card.className = 'group-card fade-in';
        card.style.animationDelay = `${i * 0.1}s`;
        card.innerHTML = `
            <h3>그룹 ${i + 1}</h3>
            <ul>
                ${group.map(name => {
                    const pot = potAssignments[name];
                    const color = potColor(pot);
                    const badge = color ? ` <span class="pot-badge" style="background:${color}">${escapeHtml(pot)}</span>` : '';
                    return `<li>${escapeHtml(name)}${badge}</li>`;
                }).join('')}
            </ul>
            <div class="food-roulette" id="food-roulette-${i}">
                <div class="roulette-display">
                    <span class="roulette-icon">🍽️</span>
                    <span class="roulette-text">룰렛을 돌려주세요!</span>
                </div>
            </div>
        `;
        groupList.appendChild(card);
    });
    const { potClashes, repeats } = findViolations(currentGroups);
    const notes = [];
    if (pots.length > 0) {
        notes.push(potClashes.length === 0
            ? '✅ 같은 포트끼리 겹친 조 없음'
            : `⚠️ 같은 포트 겹침: ${potClashes.map(escapeHtml).join(', ')}`);
    }
    if (historyLookback > 0 && lunchHistory.length > 0) {
        notes.push(repeats.length === 0
            ? `✅ 최근 ${historyLookback}회 같이 먹은 사람과 겹침 없음`
            : `⚠️ 최근에 같이 먹었지만 피할 수 없었던 조합: ${repeats.map(escapeHtml).join(', ')}`);
    }
    constraintSummary.innerHTML = notes.map(n => `<div>${n}</div>`).join('');
    constraintSummary.style.display = notes.length ? 'block' : 'none';

    currentResultRecorded = false;
    recordResultBtn.disabled = false;
    recordResultBtn.textContent = '📌 기록만 하기';

    resultsOverlay.style.display = 'flex';
    spinFoodBtn.disabled = false;
    spinFoodBtn.textContent = '🎰 음식 룰렛 돌리기!';
}

// ─── Food Roulette ────────────────────────────────────────────────────
const FOOD_EMOJIS = {
    '한식': '🍚', '일식': '🍣', '중식': '🥟', '아시아식': '🍜', '양식': '🍝',
    '패스트푸드': '🍔', '디저트': '🍰', '분식': '🍢', '베트남식': '🍲', '멕시칸': '🌮'
};

function getFoodEmoji(food) {
    return FOOD_EMOJIS[food] || '🍽️';
}

spinFoodBtn.addEventListener('click', () => {
    if (isRouletteSpinning) return;
    if (foodCategories.length === 0) {
        alert('음식 종류를 최소 1개 이상 추가해 주세요!');
        return;
    }
    isRouletteSpinning = true;
    spinFoodBtn.disabled = true;
    spinFoodBtn.textContent = '🎰 돌리는 중...';
    currentFoodResults = [];

    const spinPromises = currentGroups.map((_, i) => spinRoulette(i));
    Promise.all(spinPromises).then(() => {
        isRouletteSpinning = false;
        spinFoodBtn.disabled = false;
        spinFoodBtn.textContent = '🎰 다시 돌리기!';
    });
});

function spinRoulette(groupIndex) {
    return new Promise(resolve => {
        const display = document.querySelector(`#food-roulette-${groupIndex} .roulette-display`);
        if (!display) { resolve(); return; }

        const totalTicks = 20 + Math.floor(Math.random() * 10); // 20~29 ticks
        let tick = 0;
        let currentInterval = 50; // starts fast

        display.classList.add('spinning');

        function doTick() {
            const randomFood = foodCategories[Math.floor(Math.random() * foodCategories.length)];
            display.querySelector('.roulette-icon').textContent = getFoodEmoji(randomFood);
            display.querySelector('.roulette-text').textContent = randomFood;
            tick++;

            if (tick >= totalTicks) {
                // Final pick
                const finalFood = foodCategories[Math.floor(Math.random() * foodCategories.length)];
                display.querySelector('.roulette-icon').textContent = getFoodEmoji(finalFood);
                display.querySelector('.roulette-text').textContent = finalFood;
                display.classList.remove('spinning');
                display.classList.add('landed');
                currentFoodResults[groupIndex] = finalFood;
                setTimeout(() => {
                    display.classList.remove('landed');
                    display.classList.add('result-glow');
                }, 300);
                resolve();
                return;
            }

            // Ease out: slow down as we approach the end
            const progress = tick / totalTicks;
            currentInterval = 50 + Math.pow(progress, 2) * 250; // 50ms → ~300ms
            setTimeout(doTick, currentInterval);
        }

        doTick();
    });
}

sendSlackBtn.addEventListener('click', async () => {
    const webhookUrl = slackWebhookInput.value.trim();
    if (!webhookUrl) {
        alert('슬랙 웹훅 URL을 먼저 입력해주세요!');
        return;
    }

    const blocks = [
        {
            "type": "header",
            "text": {
                "type": "plain_text",
                "text": "🍱 오늘 점심 조 추첨 결과"
            }
        },
        {
            "type": "divider"
        }
    ];

    currentGroups.forEach((group, i) => {
        const foodInfo = currentFoodResults[i] ? ` — ${getFoodEmoji(currentFoodResults[i])} ${currentFoodResults[i]}` : '';
        blocks.push({
            "type": "section",
            "text": {
                "type": "mrkdwn",
                "text": `*그룹 ${i + 1}${foodInfo}*\n${group.join(', ')}`
            }
        });
    });

    try {
        const response = await fetch(webhookUrl, {
            method: 'POST',
            mode: 'no-cors', // Many webhooks don't support CORS; no-cors might be needed but won't let you see response
            body: JSON.stringify({
                text: "🍱 오늘 점심 조 추첨 결과입니다!",
                blocks: blocks
            })
        });
        recordCurrentResult();
        alert('슬랙으로 전송되었습니다! 이번 결과도 기록해 두었어요.\n(CORS 정책으로 인해 실제 전송 여부는 슬랙 채널에서 확인해 주세요)');
    } catch (err) {
        console.error(err);
        alert('전송 중 오류가 발생했습니다.');
    }
});

closeResultsBtn.addEventListener('click', () => {
    resultsOverlay.style.display = 'none';
    gameContainer.style.display = 'none';
    window.scrollTo({ top: 0, behavior: 'smooth' });
});

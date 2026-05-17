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

const DEFAULT_FOOD_CATEGORIES = ['한식', '일식', '중식', '아시아식', '양식'];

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
    // Render after loading both
    renderTags();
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
}

function saveFoodsToStorage() {
    localStorage.setItem('lunch_ladder_foods', JSON.stringify(foodCategories));
}

slackWebhookInput.addEventListener('change', () => {
    localStorage.setItem('lunch_ladder_slack_url', slackWebhookInput.value.trim());
});

function renderTags() {
    nameTagsContainer.innerHTML = '';
    names.forEach((name, index) => {
        const tag = document.createElement('div');
        tag.className = 'name-tag';
        tag.innerHTML = `
            <span>${name}</span>
            <div class="remove-tag" data-type="active" data-index="${index}">×</div>
        `;
        nameTagsContainer.appendChild(tag);
    });

    inactiveTagsContainer.innerHTML = '';
    inactiveNames.forEach((name, index) => {
        const tag = document.createElement('div');
        tag.className = 'name-tag inactive-tag';
        tag.innerHTML = `
            <span>${name}</span>
            <div class="remove-tag" data-type="inactive" data-index="${index}">×</div>
        `;
        inactiveTagsContainer.appendChild(tag);
    });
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
        saveToStorage();
        renderTags();
    }
});

function handleTagClick(e, type) {
    if (e.target.classList.contains('remove-tag')) {
        const index = parseInt(e.target.dataset.index);
        if (type === 'active') {
            names.splice(index, 1);
        } else {
            inactiveNames.splice(index, 1);
        }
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

startBtn.addEventListener('click', () => {
    if (isAnimating) return;
    
    if (names.length < 2) {
        alert('사다리를 생성하려면 최소 2명의 참가자가 필요합니다.');
        return;
    }

    groupSize = parseInt(groupSizeInput.value) || 4;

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

    groupSlots = calculateGroupSlots(names.length, groupSize);
    groupSlots = groupSlots.sort(() => Math.random() - 0.5);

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
                ${group.map(name => `<li>${name}</li>`).join('')}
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
        alert('슬랙으로 전송되었습니다! (CORS 정책으로 인해 실제 전송 여부는 슬랙 채널에서 확인해 주세요)');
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

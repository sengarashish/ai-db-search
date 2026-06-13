const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

let lastPlan = null;
let lastInput = null;
let selectedGoal = 'maintain';
let currentFood = null;

// Unit conversion constants.
const LB_TO_KG = 0.45359237;
const IN_TO_CM = 2.54;
const OZ_TO_G = 28.349523125;
let units = localStorage.getItem('units') || 'metric';

// --- Theme ---
const themeToggle = $('#themeToggle');
const savedTheme = localStorage.getItem('theme') || 'light';
document.documentElement.dataset.theme = savedTheme;
themeToggle.textContent = savedTheme === 'dark' ? '☀️' : '🌙';
themeToggle.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  themeToggle.textContent = next === 'dark' ? '☀️' : '🌙';
  localStorage.setItem('theme', next);
});

// --- Tabs ---
$$('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    $$('.tab').forEach((t) => t.classList.remove('active'));
    $$('.panel').forEach((p) => p.classList.remove('active'));
    tab.classList.add('active');
    $('#' + tab.dataset.tab).classList.add('active');
    if (tab.dataset.tab === 'history') loadHistory();
    if (tab.dataset.tab === 'food' && !$('#foodList').children.length) runFoodSearch('');
  });
});

// --- Goal segmented control ---
$$('.segmented[data-field="goal"] button').forEach((btn) => {
  btn.addEventListener('click', () => {
    $$('.segmented[data-field="goal"] button').forEach((b) => b.classList.remove('on'));
    btn.classList.add('on');
    selectedGoal = btn.dataset.value;
  });
});

// --- Units toggle ---
function applyUnitsUI() {
  $$('.segmented[data-field="units"] button').forEach((b) =>
    b.classList.toggle('on', b.dataset.value === units)
  );
  $$('[data-unit="metric"]').forEach((el) => (el.hidden = units !== 'metric'));
  $$('[data-unit="imperial"]').forEach((el) => (el.hidden = units !== 'imperial'));
  $$('[data-w-unit]').forEach((el) => (el.textContent = units === 'metric' ? '(kg)' : '(lb)'));
  $$('[data-amt-unit]').forEach((el) => (el.textContent = units === 'metric' ? 'g' : 'oz'));
}

$$('.segmented[data-field="units"] button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.value;
    if (target === units) return;
    convertFormValues(units, target);
    units = target;
    localStorage.setItem('units', units);
    applyUnitsUI();
    if (currentFood) analyzeFood(currentFood); // re-analyze with new amount
  });
});

// Convert the numbers already typed so switching systems keeps real values.
function convertFormValues(from, to) {
  const weight = $('input[name="weight"]');
  const heightCm = $('input[name="heightCm"]');
  const heightFt = $('input[name="heightFt"]');
  const heightIn = $('input[name="heightIn"]');
  const amount = $('#foodAmount');

  if (from === 'metric' && to === 'imperial') {
    if (weight.value) weight.value = round(Number(weight.value) / LB_TO_KG, 1);
    if (heightCm.value) {
      const totalIn = Number(heightCm.value) / IN_TO_CM;
      heightFt.value = Math.floor(totalIn / 12);
      heightIn.value = Math.round(totalIn % 12);
    }
    if (amount.value) amount.value = round(Number(amount.value) / OZ_TO_G, 1);
  } else if (from === 'imperial' && to === 'metric') {
    if (weight.value) weight.value = round(Number(weight.value) * LB_TO_KG, 1);
    const ft = Number(heightFt.value) || 0;
    const inch = Number(heightIn.value) || 0;
    if (ft || inch) heightCm.value = Math.round((ft * 12 + inch) * IN_TO_CM);
    if (amount.value) amount.value = round(Number(amount.value) * OZ_TO_G);
  }
}

// --- Plan form ---
$('#planForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const errEl = $('#planError');
  errEl.hidden = true;

  let heightCm, weightKg;
  if (units === 'metric') {
    heightCm = Number(fd.get('heightCm'));
    weightKg = Number(fd.get('weight'));
  } else {
    heightCm = (Number(fd.get('heightFt')) * 12 + Number(fd.get('heightIn'))) * IN_TO_CM;
    weightKg = Number(fd.get('weight')) * LB_TO_KG;
  }

  const input = {
    age: Number(fd.get('age')),
    sex: fd.get('sex'),
    heightCm: round(heightCm, 1),
    weightKg: round(weightKg, 1),
    activity: fd.get('activity'),
    goal: selectedGoal
  };

  try {
    const res = await fetch('/api/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Something went wrong.');
    lastPlan = data;
    lastInput = input;
    renderPlan(data);
  } catch (err) {
    errEl.textContent = err.message;
    errEl.hidden = false;
  }
});

function renderPlan(p) {
  $('#planResult').hidden = false;
  $('#targetCalories').textContent = p.targetCalories.toLocaleString();
  $('#proteinG').textContent = p.proteinG + 'g';
  $('#carbsG').textContent = p.carbsG + 'g';
  $('#fatG').textContent = p.fatG + 'g';
  $('#bmr').textContent = p.bmr.toLocaleString();
  $('#tdee').textContent = p.tdee.toLocaleString();
  $('#fiberG').textContent = p.fiberG;
  // Water shown as L (metric) or US cups (imperial).
  const waterStat = $('#waterL');
  if (units === 'imperial') {
    waterStat.textContent = round(p.waterL / 0.2366, 1);
    waterStat.nextElementSibling.textContent = 'cups';
  } else {
    waterStat.textContent = p.waterL;
    waterStat.nextElementSibling.textContent = 'L';
  }

  const cals = { protein: p.proteinG * 4, carbs: p.carbsG * 4, fat: p.fatG * 9 };
  const total = cals.protein + cals.carbs + cals.fat || 1;
  $('.macro[data-macro="protein"] .bar i').style.width = (cals.protein / total * 100) + '%';
  $('.macro[data-macro="carbs"] .bar i').style.width = (cals.carbs / total * 100) + '%';
  $('.macro[data-macro="fat"] .bar i').style.width = (cals.fat / total * 100) + '%';

  const badge = $('#bmiBadge');
  badge.textContent = `BMI ${p.bmi} · ${p.bmiCategory}`;
  badge.className = 'badge' + (p.bmiCategory === 'Normal' ? '' : p.bmiCategory === 'Obese' ? ' bad' : ' warn');

  $('#planResult').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// --- Save plan ---
$('#savePlan').addEventListener('click', async () => {
  if (!lastPlan) return;
  const name = $('#planName').value.trim();
  await fetch('/api/plans', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, input: lastInput, plan: lastPlan })
  });
  $('#planName').value = '';
  const btn = $('#savePlan');
  btn.textContent = '✓ Saved';
  setTimeout(() => (btn.textContent = '💾 Save'), 1500);
});

// --- Food search (local DB + Open Food Facts) ---
let searchTimer;
$('#foodSearch').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => runFoodSearch(e.target.value), 250);
});
$('#foodAmount').addEventListener('change', () => {
  if (currentFood) analyzeFood(currentFood);
});

async function runFoodSearch(q) {
  const list = $('#foodList');
  const status = $('#foodStatus');
  list.innerHTML = '';

  // Local results first (instant).
  const local = await (await fetch('/api/foods?q=' + encodeURIComponent(q))).json();
  if (local.length) {
    list.appendChild(divider('Local foods'));
    local.forEach((f) => list.appendChild(foodRow({ ...f, source: 'local' })));
  }

  // External web results (needs a query of at least 2 chars).
  if (q.trim().length >= 2) {
    status.hidden = false;
    status.textContent = '🔎 Searching the web…';
    try {
      const res = await fetch('/api/foods/external?q=' + encodeURIComponent(q));
      if (!res.ok) throw new Error();
      const ext = await res.json();
      if (ext.length) {
        list.appendChild(divider('From the web'));
        ext.forEach((f) => list.appendChild(foodRow(f)));
        status.hidden = true;
      } else {
        status.textContent = 'No web results for that term.';
      }
    } catch {
      status.textContent = '⚠️ Could not reach the web food database (showing local only).';
    }
  } else {
    status.hidden = true;
  }

  if (!list.children.length) list.innerHTML = '<li class="empty">No foods found.</li>';
}

function divider(text) {
  const li = document.createElement('li');
  li.className = 'divider';
  li.textContent = text;
  return li;
}

function foodRow(f) {
  const li = document.createElement('li');
  const img = f.image ? `<img class="food-thumb" src="${f.image}" alt="" loading="lazy" />` : '';
  const tag = f.source === 'off' ? '<span class="src-tag web">web</span>' : '<span class="src-tag">local</span>';
  li.innerHTML = `
    <div class="food-main">
      ${img}
      <div class="txt"><strong>${escapeHtml(f.name)}</strong> <span class="cat">${escapeHtml(f.category)}</span> ${tag}</div>
    </div>
    <span class="kcal">${f.calories} kcal/100g</span>`;
  li.addEventListener('click', () => analyzeFood(f));
  return li;
}

async function analyzeFood(f) {
  currentFood = f;
  const amt = Number($('#foodAmount').value) || 100;
  const grams = units === 'imperial' ? amt * OZ_TO_G : amt;

  const res = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...f, grams })
  });
  const data = await res.json();

  $('#foodResult').hidden = false;
  $('#foodName').textContent = data.food.name;
  $('#foodCategory').textContent = data.food.category;
  const imgEl = $('#foodImage');
  if (data.food.image) {
    imgEl.src = data.food.image;
    imgEl.hidden = false;
  } else {
    imgEl.hidden = true;
  }
  $('#foodCalories').textContent = data.nutrition.calories.toLocaleString();
  $('#foodAmountLabel').textContent = amt;
  $('#fProtein').textContent = data.nutrition.protein;
  $('#fCarbs').textContent = data.nutrition.carbs;
  $('#fFat').textContent = data.nutrition.fat;
  $('#fFiber').textContent = data.nutrition.fiber;

  const sup = $('#supplements');
  sup.innerHTML = '';
  if (!data.supplements.length) {
    sup.innerHTML = '<p class="balanced">✓ This food is already well balanced!</p>';
  } else {
    for (const s of data.supplements) {
      const div = document.createElement('div');
      div.className = 'supplement';
      div.innerHTML = `<div class="reason">${escapeHtml(s.reason)}</div><div class="chips">${s.foods.map((x) => `<span class="chip">${escapeHtml(x)}</span>`).join('')}</div>`;
      sup.appendChild(div);
    }
  }
  $('#foodResult').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// --- History ---
async function loadHistory() {
  const res = await fetch('/api/plans');
  const plans = await res.json();
  const list = $('#historyList');
  list.innerHTML = '';
  if (!plans.length) {
    list.innerHTML = '<p class="empty">No saved plans yet. Calculate and save one from the Plan tab.</p>';
    return;
  }
  for (const p of plans) {
    const date = new Date(p.created_at + 'Z').toLocaleString();
    const item = document.createElement('div');
    item.className = 'history-item';
    item.innerHTML = `
      <div>
        <div class="title">${escapeHtml(p.name || 'Untitled plan')}</div>
        <div class="meta">${p.age}y · ${p.sex} · ${p.goal} · ${date}</div>
      </div>
      <div style="display:flex;align-items:center;gap:14px">
        <div class="cals">${Math.round(p.target_calories).toLocaleString()} kcal</div>
        <button class="del-btn" data-id="${p.id}" title="Delete">🗑</button>
      </div>`;
    item.querySelector('.del-btn').addEventListener('click', async () => {
      await fetch('/api/plans/' + p.id, { method: 'DELETE' });
      loadHistory();
    });
    list.appendChild(item);
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function round(n, dp = 0) {
  const m = 10 ** dp;
  return Math.round(n * m) / m;
}

applyUnitsUI();

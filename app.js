// ============================================================================
// БЛОК 1: ИНИЦИАЛИЗАЦИЯ TELEGRAM И НАСТРОЙКИ ЭКРАНА
// ============================================================================
if (window.Telegram && window.Telegram.WebApp) {
  const app = window.Telegram.WebApp;
  app.ready();
  app.expand();
  if (app.disableVerticalSwipes) app.disableVerticalSwipes();
  
  const setHeight = () => { 
    document.documentElement.style.setProperty('--tg-viewport-stable-height', app.viewportStableHeight + 'px'); 
  };
  setHeight();
  app.onEvent('viewportChanged', setHeight);
}

// Функция плавного входа в приложение (вызывается по кнопке на экране-заставке)
function enterApp() {
  const titleScreen = document.getElementById('title-screen');
  if (titleScreen) {
    titleScreen.style.opacity = '0';
    setTimeout(() => {
      titleScreen.style.display = 'none';
      titleScreen.remove();
      showRulesModal(); // Показываем правила после входа
    }, 1000);
  }
}

// Предзагрузка голосов для iOS
if ('speechSynthesis' in window) {
  speechSynthesis.getVoices();
  speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices();
}

// ============================================================================
// БЛОК 2: ГЛОБАЛЬНЫЕ ПЕРЕМЕННЫЕ И СОСТОЯНИЕ
// ============================================================================
let view = 'home'; 
let activeCaseId = null;
let activeLectureId = null; 
let state = null;
let currentLevelFilter = 'easy';
let currentLectureFilter = 'base';
let lastWonCaseId = null;
let lastCompletedLectureId = null; 
let achievementQueue = [];

let soundEnabled = localStorage.getItem('cabinet_sound') !== 'false';
let hasSubscription = localStorage.getItem('sub_active') === '1';
const TRIAL_CASE_ID = 'maniac'; 

const root = document.getElementById('app');
const backBtn = document.getElementById('back-btn');
const bottomNav = document.getElementById('bottom-nav');

// ============================================================================
// БЛОК 3: СИСТЕМА ЗВУКА, СИНТЕЗА РЕЧИ И ВИБРАЦИИ
// ============================================================================
let speechVoices = [];
if ('speechSynthesis' in window) {
  speechVoices = speechSynthesis.getVoices();
  speechSynthesis.onvoiceschanged = () => { speechVoices = speechSynthesis.getVoices(); };
}

function canVoice(caseId) { return hasSubscription || caseId === TRIAL_CASE_ID; }

function speak(text, gender) {
  if (!soundEnabled || !('speechSynthesis' in window)) return;
  
  try {
    speechSynthesis.cancel(); 
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ru-RU'; 
    u.volume = 0.9;
    u.rate = 0.95;

    const ruVoices = speechVoices.filter(v => v.lang && v.lang.toLowerCase().startsWith('ru'));
    if (ruVoices.length > 0) {
      if (gender === 'male') {
        const male = ruVoices.find(v => /pavel|yuri|maxim|male/i.test(v.name));
        if (male) u.voice = male; else u.pitch = 0.6;
      } else {
        const female = ruVoices.find(v => /milena|alena|tatyana|svetlana|female|Google/i.test(v.name));
        if (female) u.voice = female; else u.pitch = 1.15;
      }
    }
    
    setTimeout(() => { speechSynthesis.speak(u); }, 100);
  } catch (e) {
    console.warn("Ошибка синтеза речи", e);
  }
}

// --- СИСТЕМА МУЗЫКИ (РАБОТАЕТ ОДИНАКОВО НА ВСЕХ УСТРОЙСТВАХ) ---
let audioCtx = null;
let bgMusicSource = null;
let bgMusicGain = null;
let bgMusicVolume = parseFloat(localStorage.getItem('cabinet_bg_volume') || '0.05'); // Громкость по умолчанию

function initAudio() {
  if (audioCtx) return;
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();

    // Принудительно "будим" аудио-контекст при клике
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }

    // Загружаем музыку через Web Audio API, чтобы обойти ограничения iOS
    fetch('bg_music.mp3')
      .then(response => {
        if (!response.ok) throw new Error('Файл bg_music.mp3 не найден на сервере (404)');
        return response.arrayBuffer();
      })
      .then(arrayBuffer => audioCtx.decodeAudioData(arrayBuffer))
      .then(audioBuffer => {
        bgMusicSource = audioCtx.createBufferSource();
        bgMusicSource.buffer = audioBuffer;
        bgMusicSource.loop = true;

        bgMusicGain = audioCtx.createGain();
        bgMusicGain.gain.value = soundEnabled ? bgMusicVolume : 0; // Задаем громкость

        bgMusicSource.connect(bgMusicGain);
        bgMusicGain.connect(audioCtx.destination);
        
        if (soundEnabled) {
          bgMusicSource.start(0);
        }
      })
      .catch(e => console.error("Ошибка загрузки фоновой музыки:", e.message));

  } catch (e) { console.log("Аудио не поддерживается", e); }
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  localStorage.setItem('cabinet_sound', soundEnabled);
  document.getElementById('sound-btn').innerHTML = soundEnabled ? '🔊' : '🔇';
  
  if (soundEnabled) { 
    if (!audioCtx) initAudio(); 
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    if (bgMusicGain) bgMusicGain.gain.value = bgMusicVolume; 
  } else { 
    if (bgMusicGain) bgMusicGain.gain.value = 0; 
    if ('speechSynthesis' in window) speechSynthesis.cancel(); 
  }

  // Обновляем тумблер в настройках, если мы находимся на экране статистики
  const toggleBtn = document.getElementById('toggle-sound-btn');
  if (toggleBtn) {
    toggleBtn.style.background = soundEnabled ? '#9dcf9f' : '#333';
    toggleBtn.style.borderColor = soundEnabled ? '#9dcf9f' : '#555';
    toggleBtn.innerHTML = `<div style="position:absolute; top:2px; left:${soundEnabled ? '22px' : '2px'}; width:18px; height:18px; background:${soundEnabled ? '#0b0d10' : '#888'}; border-radius:50%; transition:all 0.3s;"></div>`;
  }
}

function playSound(type) {
  if (!soundEnabled || !audioCtx) return;
  const now = audioCtx.currentTime;
  
  if (type === 'click') {
    const osc = audioCtx.createOscillator(); const gain = audioCtx.createGain();
    osc.type = 'sine'; osc.frequency.setValueAtTime(600, now); osc.frequency.exponentialRampToValueAtTime(800, now + 0.04);
    gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(0.06, now + 0.005); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain); gain.connect(audioCtx.destination); osc.start(now); osc.stop(now + 0.06);
  } else if (type === 'success') {
    const playNote = (f, s, d, v) => { const o = audioCtx.createOscillator(); const g = audioCtx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f, s); g.gain.setValueAtTime(v, s); g.gain.exponentialRampToValueAtTime(0.01, s + d); o.connect(g); g.connect(audioCtx.destination); o.start(s); o.stop(s + d); };
    playNote(880, now, 0.3, 0.1); playNote(1100, now + 0.08, 0.4, 0.1); 
  } else if (type === 'win') {
    const playNote = (f, s, d, v, w) => { const o = audioCtx.createOscillator(); const g = audioCtx.createGain(); o.type = w; o.frequency.setValueAtTime(f, s); g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(v, s + 0.02); g.gain.exponentialRampToValueAtTime(0.001, s + d); o.connect(g); g.connect(audioCtx.destination); o.start(s); o.stop(s + d); };
    playNote(130.81, now, 1.5, 0.15, 'sine'); playNote(523.25, now + 0.05, 0.6, 0.1, 'triangle'); playNote(659.25, now + 0.15, 0.6, 0.1, 'triangle'); playNote(783.99, now + 0.25, 0.8, 0.1, 'triangle'); playNote(1046.50, now + 0.35, 1.2, 0.15, 'triangle'); 
  } else if (type === 'error') {
    const osc = audioCtx.createOscillator(); const gain = audioCtx.createGain();
    osc.type = 'sawtooth'; osc.frequency.setValueAtTime(180, now); osc.frequency.exponentialRampToValueAtTime(100, now + 0.15);
    gain.gain.setValueAtTime(0.1, now); gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
    osc.connect(gain); gain.connect(audioCtx.destination); osc.start(now); osc.stop(now + 0.2);
  } else if (type === 'empty') {
    const osc = audioCtx.createOscillator(); const gain = audioCtx.createGain();
    osc.type = 'triangle'; 
    osc.frequency.setValueAtTime(250, now); 
    osc.frequency.exponentialRampToValueAtTime(150, now + 0.1);
    gain.gain.setValueAtTime(0.1, now); 
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
    osc.connect(gain); gain.connect(audioCtx.destination); 
    osc.start(now); osc.stop(now + 0.1);
  }
}

function vibrate(type) {
  if (!soundEnabled) return;
  if (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.HapticFeedback) {
    if (type==='success') window.Telegram.WebApp.HapticFeedback.notificationOccurred('success');
    if (type==='error') window.Telegram.WebApp.HapticFeedback.notificationOccurred('error');
    if (type==='click') window.Telegram.WebApp.HapticFeedback.impactOccurred('light');
    if (type==='win') window.Telegram.WebApp.HapticFeedback.notificationOccurred('success');
  } else if (navigator.vibrate) {
    if (type==='success') navigator.vibrate([50,50,50]);
    if (type==='error') navigator.vibrate(100);
    if (type==='click') navigator.vibrate(10);
    if (type==='win') navigator.vibrate([100,50,100,50,200]);
  }
}

// ============================================================================
// БЛОК 4: УТИЛИТЫ И РАБОТА С ДАННЫМИ (LOCALSTORAGE)
// ============================================================================
function resetCase() { 
  state = { step: 0, score: 0, clues: new Set(), history: [], asked: new Set(), version: null, currentStepAsked: 0, trust: 100, pendingEvent: null, usedEvents: new Set(), eventsTriggered: 0, failed: false }; 
}
function getSkills() { return JSON.parse(localStorage.getItem('cabinet_skills') || '{"intellect":0,"deduction":0,"empathy":0,"attention":0}'); }

function addSkill(skillName, uniqueKey) {
  if (!skillName) return;
  let awarded = JSON.parse(localStorage.getItem('cabinet_awarded_skills') || '{}');
  let key = activeCaseId + '_' + uniqueKey;
  if (awarded[key]) return; 
  awarded[key] = true;
  localStorage.setItem('cabinet_awarded_skills', JSON.stringify(awarded));
  const skills = getSkills();
  if (skills[skillName] !== undefined) { skills[skillName] += 1; localStorage.setItem('cabinet_skills', JSON.stringify(skills)); }
}

function getTodayString() { const today = new Date(); return `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`; }
function addStudyCounter() { let counters = JSON.parse(localStorage.getItem('cabinet_counters_by_date') || '{}'); const today = getTodayString(); if (!counters[today]) counters[today] = { cases: 0, study: 0 }; counters[today].study += 1; localStorage.setItem('cabinet_counters_by_date', JSON.stringify(counters)); }
function trackVisit() { const today = new Date().getDay(); const dayIndex = today === 0 ? 6 : today - 1; let visits = JSON.parse(localStorage.getItem('cabinet_visits') || '[]'); if (!visits.includes(dayIndex)) { visits.push(dayIndex); localStorage.setItem('cabinet_visits', JSON.stringify(visits)); } }

function resetAllProgress() {
  if(confirm("Вы уверены, что хотите полностью сбросить весь прогресс?")) { localStorage.clear(); location.reload(); }
}

// ============================================================================
// БЛОК 5: СИСТЕМА ДОСТИЖЕНИЙ
// ============================================================================
function checkAchievements() {
  let unlocked = JSON.parse(localStorage.getItem('cabinet_achievements') || '[]');
  let newUnlocked = false;
  const completedCases = JSON.parse(localStorage.getItem('cabinet_completed_cases') || '[]');
  const completedLectures = JSON.parse(localStorage.getItem('cabinet_completed_lectures') || '[]');
  const skills = getSkills();
  const hour = new Date().getHours();
  
  const addAch = (id) => {
    if (!unlocked.includes(id)) {
      unlocked.push(id);
      if (!achievementQueue.includes(id)) achievementQueue.push(id);
      newUnlocked = true;
    }
  };

  if (completedCases.length >= 1) addAch('first_case');
  let hasPerfect = false;
  for (let id in CASES) {
    const prog = JSON.parse(localStorage.getItem('cabinet_progress') || '{}');
    if (prog[id] === 100) hasPerfect = true;
  }
  if (hasPerfect) addAch('all_clues');
  if (completedLectures.length >= 5) addAch('five_lectures');
  if (hour >= 3 && hour < 5) addAch('night_psychologist');
  if (skills.empathy >= 10) addAch('empathy_master');
  
  if (newUnlocked) { localStorage.setItem('cabinet_achievements', JSON.stringify(unlocked)); playSound('success'); vibrate('success'); }
}

function showNextAchievement() {
  if (achievementQueue.length === 0) return;
  const achId = achievementQueue[0];
  const ach = ACHIEVEMENTS.find(a => a.id === achId);
  if (!ach) { achievementQueue.shift(); return showNextAchievement(); }

  const overlay = document.createElement('div');
  overlay.className = 'achievement-overlay';
  overlay.innerHTML = `
    <div class="ach-card ach-unlocked" style="transform: scale(1.1); transition: transform 0.3s; max-width: 320px; margin: 0 auto; box-shadow: 0 10px 30px rgba(0,0,0,0.8);">
      <div class="stamp-done stamp-animate ach-stamp" style="font-size: 14px; padding: 4px 12px;">Получено</div>
      <div class="ach-icon" style="font-size: 40px;">${ach.icon}</div>
      <div class="ach-text">
        <div class="ach-title" style="color:#2b2b2b; text-transform:uppercase; font-size: 16px;">${ach.title}</div>
        <div class="ach-desc" style="color:#555; font-size: 13px;">${ach.desc}</div>
      </div>
    </div>
    <button class="action" style="margin-top:20px; background:#4a5a50; color:#fff; border:none; text-align:center;" onclick="closeAchievementPopup()">Отлично!</button>
  `;
  document.body.appendChild(overlay);
}

function closeAchievementPopup() {
  const overlay = document.querySelector('.achievement-overlay');
  if (overlay) overlay.remove();
  achievementQueue.shift();
  if (achievementQueue.length > 0) { setTimeout(showNextAchievement, 300); } else { render(); }
}

// ============================================================================
// БЛОК 6: НАВИГАЦИЯ И УПРАВЛЕНИЕ ЭКРАНАМИ
// ============================================================================
document.addEventListener("DOMContentLoaded", () => { 
  document.getElementById('sound-btn').innerHTML = soundEnabled ? '🔊' : '🔇'; 
  checkAchievements();
  
  const btnCase = document.getElementById('btn-menu-case');
  const btnStudy = document.getElementById('btn-menu-study');
  
  if (btnCase) {
    btnCase.addEventListener('click', openCaseMenu);
    btnCase.addEventListener('touchstart', function(e) { e.preventDefault(); openCaseMenu(); }, { passive: false });
  }
  if (btnStudy) {
    btnStudy.addEventListener('click', openStudy);
    btnStudy.addEventListener('touchstart', function(e) { e.preventDefault(); openStudy(); }, { passive: false });
  }
});
document.addEventListener("click", () => { if (!audioCtx && soundEnabled) initAudio(); }, { once: true });

function render() {
  if (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.BackButton) {
    const tg = window.Telegram.WebApp;
    if (view === 'home') {
      tg.BackButton.hide();
    } else {
      tg.BackButton.show();
      tg.BackButton.offClick();
      tg.BackButton.onClick(() => {
        if (view === 'case') { if (activeCaseId !== null) openCaseMenu(); else goHome(); }
        else if (view === 'study') goHome();
        else if (view === 'lecture') openStudy();
        else if (view === 'stats') goHome();
        else if (view === 'achievements') openStats();
        else if (view === 'glossary') openStudy();
        else goHome();
      });
    }
  }

  if (backBtn) {
    if (view === 'home') { backBtn.style.display = 'none'; } 
    else {
      backBtn.style.display = 'block';
      if (view === 'case') {
        if (activeCaseId !== null) { backBtn.innerHTML = '← К делам'; backBtn.onclick = openCaseMenu; }
        else { backBtn.innerHTML = '← В меню'; backBtn.onclick = goHome; }
      }
      else if (view === 'study') { backBtn.innerHTML = '← В меню'; backBtn.onclick = goHome; }
      else if (view === 'lecture') { backBtn.innerHTML = '← К лекциям'; backBtn.onclick = openStudy; }
      else if (view === 'stats') { backBtn.innerHTML = '← В меню'; backBtn.onclick = goHome; }
      else if (view === 'achievements') { backBtn.innerHTML = '← К статистике'; backBtn.onclick = openStats; }
      else if (view === 'glossary') { backBtn.innerHTML = '← К лекциям'; backBtn.onclick = openStudy; }
      else { backBtn.innerHTML = '← В меню'; backBtn.onclick = goHome; }
    }
  }

  if (bottomNav) {
    if (view === 'home') bottomNav.style.display = 'block';
    else bottomNav.style.display = 'none';
  }
  
  if (view === 'home') renderHome();
  else if (view === 'study') renderStudy();
  else if (view === 'lecture') renderLecture();
  else if (view === 'achievements') renderAchievements();
  else if (view === 'glossary') renderGlossary();
  else if (view === 'case') activeCaseId ? renderCase() : renderCaseMenu();
  else if (view === 'stats') renderStats();

  setTimeout(() => { if (achievementQueue.length > 0) showNextAchievement(); }, 500);
}

function goHome() { playSound('click'); view = 'home'; activeCaseId = null; activeLectureId = null; resetCase(); render(); }
function openCaseMenu() { playSound('click'); view = 'case'; activeCaseId = null; render(); }
function openStudy() { playSound('click'); view = 'study'; activeLectureId = null; render(); }
function openAchievements() { playSound('click'); view = 'achievements'; render(); }
function openGlossary() { playSound('click'); view = 'glossary'; render(); }
function setLevel(level) { playSound('click'); currentLevelFilter = level; renderCaseMenu(); }
function setLectureLevel(level) { playSound('click'); currentLectureFilter = level; renderStudy(); }

function startCase(caseId) {
  const c = CASES[caseId];
  if (c.level === 'hard' && !localStorage.getItem('cabinet_subscription')) {
    if(confirm("Дела уровня «Сложный» доступны по подписке. Перейти к оформлению?")) { alert("Это демо-версия. Здесь могла бы быть оплата."); }
    return;
  }
  playSound('click'); activeCaseId = caseId; resetCase(); render(); 
}

function openLecture(lectureId) {
  const lec = LECTURES[lectureId];
  if (lec.level === 'advanced' && !localStorage.getItem('cabinet_subscription')) {
    if(confirm("Эта лекция доступна по подписке. Перейти к оформлению?")) { alert("Это демо-версия. Здесь могла бы быть оплата."); }
    return;
  }
  playSound('click'); activeLectureId = lectureId; view = 'lecture'; render();
}
function openStats() { playSound('click'); view = 'stats'; render(); }

// ============================================================================
// МАССИВ СЛУЧАЙНЫХ СОБЫТИЙ (Должен быть до Блока 7!)
// ============================================================================
const EVENTS = [
  { id: 'silence', text: 'Клиент внезапно замолкает и отводит взгляд в сторону.', options: [ { text: 'Сделать паузу и дать ему время', effect: 10 }, { text: 'Сразу задать следующий вопрос', effect: -10 }, { text: 'Мягко спросить: «О чём вы сейчас думаете?»', effect: 5 } ]},
  { id: 'cry', text: 'Клиент начинает плакать, закрывая лицо руками.', options: [ { text: 'Молча предложить воду и салфетки', effect: 10 }, { text: 'Сказать: «Успокойтесь, возьмите себя в руки»', effect: -15 }, { text: 'Спросить: «Что именно вызвало эти слёзы?»', effect: 5 } ]},
  { id: 'angry', text: 'Клиент злится и повышает голос: «Вы меня вообще слушаете?!»', options: [ { text: 'Признать его право злиться: «Я вижу, вам больно»', effect: 10 }, { text: 'Начать спорить и защищаться', effect: -20 }, { text: 'Молча перевести тему на другой вопрос', effect: -5 } ]},
  { id: 'panic', text: 'Клиент начинает часто дышать и хватается за сердце: «Мне кажется, я сейчас умру».', options: [ { text: 'Спокойно предложить подышать вместе', effect: 10 }, { text: 'Сказать: «Это просто паника, успокойтесь»', effect: -15 }, { text: 'Вызвать скорую', effect: -5 } ]},
  { id: 'laugh', text: 'Клиент нервно смеётся и говорит: «Даже не знаю, зачем я вам это рассказываю».', options: [ { text: 'Поддержать: «Иногда смех помогает снять напряжение»', effect: 10 }, { text: 'Строго сказать: «Здесь не место шуткам»', effect: -15 }, { text: 'Спросить: «Что стоит за этим смехом?»', effect: 5 } ]},
  { id: 'distracted', text: 'Клиент отвлекается на телефон и говорит: «Извините, очень важное сообщение».', options: [ { text: 'Спокойно подождать и продолжить', effect: 5 }, { text: 'Раздражённо сказать: «Мы здесь не для этого»', effect: -15 }, { text: 'Спросить: «Это связано с тем, о чём мы говорим?»', effect: 10 } ]},
  { id: 'guilt', text: 'Клиент начинает извиняться: «Простите, что я трачу ваше время».', options: [ { text: 'Ответить: «Ваше время и ваши чувства важны»', effect: 10 }, { text: 'Сказать: «Да, давайте быстрее»', effect: -20 }, { text: 'Спросить: «Почему вы чувствуете себя виноватым?»', effect: 5 } ]},
  { id: 'compliment', text: 'Клиент неожиданно хвалит вас: «Вы единственный, кто меня понимает».', options: [ { text: 'Мягко вернуть фокус: «Расскажите, что именно вас поняло?»', effect: 10 }, { text: 'Согласиться: «Да, я профессионал»', effect: -10 }, { text: 'Смутиться и промолчать', effect: -5 } ]},
  { id: 'distrust', text: 'Клиент сомневается: «А вы вообще компетентны? Может, вы студент-практикант?»', options: [ { text: 'Спокойно ответить: «Важно, чтобы вам было комфортно. Что вас настораживает?»', effect: 10 }, { text: 'Обидеться и защищаться', effect: -20 }, { text: 'Перевести тему', effect: -5 } ]},
  { id: 'forget', text: 'Клиент хмурится: «Извините, я забыл, о чём мы говорили».', options: [ { text: 'Кратко напомнить ключевую мысль', effect: 10 }, { text: 'Сказать: «Вы невнимательны»', effect: -15 }, { text: 'Спросить: «Что запомнилось вам?»', effect: 5 } ]},
  { id: 'somatic', text: 'Клиент жалуется: «У меня разболелась голова от этих разговоров».', options: [ { text: 'Предложить паузу и воду', effect: 10 }, { text: 'Сказать: «Это психосоматика, вы придумываете»', effect: -20 }, { text: 'Спросить: «Когда именно началась боль?»', effect: 5 } ]},
  { id: 'manipulation', text: 'Клиент пытается перевести внимание: «А вы сами как справляетесь с таким?»', options: [ { text: 'Мягко вернуть границы: «Давайте вернёмся к вам»', effect: 10 }, { text: 'Рассказать о себе', effect: -15 }, { text: 'Отказаться отвечать резко', effect: -5 } ]}
];

// ============================================================================
// БЛОК 7: ЛОГИКА ИГРОВОГО ПРОЦЕССА
// ============================================================================
function startInterview() { 
  if (state.step !== 0) return; 
  playSound('click'); state.step = 1; state.currentStepAsked = 0;
  let progressData = JSON.parse(localStorage.getItem('cabinet_progress') || '{}');
  if (!progressData[activeCaseId] || progressData[activeCaseId] < 30) { progressData[activeCaseId] = 30; localStorage.setItem('cabinet_progress', JSON.stringify(progressData)); }
  render(); 
}

function ask(qid, btn) {
  if (state.asked.has(qid)) return; 
  
  const step = CASES[activeCaseId].steps[state.step - 1]; 
  const q = step.questions.find(x => x.id === qid); 
  if (!q) return;
  
  // Визуальный отклик на нажатие (кнопка сжимается)
  if (btn) {
    btn.style.transform = 'scale(0.96)';
    btn.style.opacity = '0.7';
    btn.style.transition = 'all 0.15s';
  }

  // Задержка 150 мс, чтобы Android успел отрисовать нажатие и не было "тупняка"
  setTimeout(() => {
      playSound('click'); 
    state.asked.add(qid); 
    state.score += q.score || 0; 
    
    if (q.clue) {
      state.clues.add(q.clue);
      playSound('success'); // Звонкий звук, если нашли зацепку
    } else {
      playSound('empty'); // Глухой звук, если вопрос пустой
    }
    
    if (q.skill) addSkill(q.skill, q.id);
    
    state.history.push({ q: q.text, a: q.answer, clue: q.clue });
    state.currentStepAsked += 1;

    let eventTriggered = false;
    if (Math.random() < 0.3 && !state.pendingEvent) {
      let availableEvents = EVENTS.filter(e => !state.usedEvents.has(e.id));
      if (availableEvents.length > 0) {
        let ev = availableEvents[Math.floor(Math.random() * availableEvents.length)];
        state.pendingEvent = ev;
        state.usedEvents.add(ev.id);
        state.eventsTriggered++;
        eventTriggered = true;
      }
    }

    let allowedTries = step.questions.filter(question => question.clue !== null).length;
    if (allowedTries === 0) allowedTries = 1;
    
    if (!eventTriggered && state.currentStepAsked >= allowedTries) {
      state.step += 1;
      state.currentStepAsked = 0;
    }
    
    render();

    if (canVoice(activeCaseId)) {
      setTimeout(() => { speak(q.answer, CASES[activeCaseId].gender); }, 50);
    }
  }, 150);
}

function resolveEvent(index) {
  if (!state.pendingEvent) return; 
  const ev = state.pendingEvent;
  const opt = ev.options[index];
  state.trust += opt.effect;
  if (state.trust > 100) state.trust = 100;
  if (state.trust < 0) state.trust = 0;

  if (opt.effect > 0) { playSound('success'); vibrate('success'); }
  else if (opt.effect < 0) { playSound('error'); vibrate('error'); }

  state.pendingEvent = null;
  if (state.trust <= 0) { state.failed = true; render(); return; }

  const step = CASES[activeCaseId].steps[state.step - 1];
  let allowedTries = step.questions.filter(question => question.clue !== null).length;
  if (allowedTries === 0) allowedTries = 1;
  if (state.currentStepAsked >= allowedTries) { state.step += 1; state.currentStepAsked = 0; }
  render();
}

function chooseVersion(id) {
  if (state.version) return; 
  playSound('click'); state.version = id; state.step = 4; 
  const isCorrect = id === CASES[activeCaseId].correctVersion;
  const minClues = CASES[activeCaseId].minClues || 3;
  const enoughClues = state.clues.size >= minClues;

  if (isCorrect && enoughClues) { addSkill('intellect', 'final_version'); state.score += 5; }

  let totalClues = 0;
  CASES[activeCaseId].steps.forEach(s => { s.questions.forEach(q => { if (q.clue) totalClues++; }); });

  let finalPercent = 30;
  if (isCorrect && enoughClues) {
    let missing = totalClues - state.clues.size;
    if (missing === 0) finalPercent = 100;
    else if (missing === 1) finalPercent = 80;
    else if (missing === 2) finalPercent = 50;
    else finalPercent = 30;
  }

  let progressData = JSON.parse(localStorage.getItem('cabinet_progress') || '{}');
  if (progressData[activeCaseId] === undefined || finalPercent > progressData[activeCaseId]) {
    progressData[activeCaseId] = finalPercent; localStorage.setItem('cabinet_progress', JSON.stringify(progressData));
  }

  const cLevel = CASES[activeCaseId].level;
  let completedForStats = JSON.parse(localStorage.getItem('cabinet_completed_cases') || '[]');
  if (!completedForStats.includes(activeCaseId)) {
    let shouldCount = false;
    if (cLevel === 'easy' && finalPercent === 100) shouldCount = true;
    else if (cLevel === 'medium' || cLevel === 'hard') shouldCount = true;

    if (shouldCount) {
       completedForStats.push(activeCaseId); localStorage.setItem('cabinet_completed_cases', JSON.stringify(completedForStats));
       let counters = JSON.parse(localStorage.getItem('cabinet_counters_by_date') || '{}'); 
       const today = getTodayString(); 
       if (!counters[today]) counters[today] = { cases: 0, study: 0 }; 
       counters[today].cases += 1; localStorage.setItem('cabinet_counters_by_date', JSON.stringify(counters)); 
    }
  }
  if (isCorrect) { playSound('win'); vibrate('win'); } else { playSound('error'); vibrate('error'); }
  render();
}

function completeLecture(id) {
  let completedLectures = JSON.parse(localStorage.getItem('cabinet_completed_lectures') || '[]');
  if (!completedLectures.includes(id)) {
    completedLectures.push(id); localStorage.setItem('cabinet_completed_lectures', JSON.stringify(completedLectures));
    addStudyCounter(); lastCompletedLectureId = id; checkAchievements(); openStudy(); 
  }
}

function finishCase() {
  playSound('click');
  lastWonCaseId = activeCaseId; 
  checkAchievements(); 
  openCaseMenu(); 
}

// ============================================================================
// БЛОК 8: ФУНКЦИИ ОТРИСОВКИ ИНТЕРФЕЙСА (UI)
// ============================================================================
function renderHome() {
  const completed = JSON.parse(localStorage.getItem('cabinet_completed_cases') || '[]');
  const skills = getSkills();
  const today = new Date();
  let status = "Стажёр"; let nextLevelText = "до Практиканта"; let progressToNext = (completed.length / 3) * 100;
  if (completed.length >= 3 && completed.length < 5) { status = "Практикант"; nextLevelText = "до Психолога"; progressToNext = ((completed.length - 3) / 2) * 100; }
  if (completed.length >= 5 && completed.length < 10) { status = "Психолог"; nextLevelText = "до Эксперта"; progressToNext = ((completed.length - 5) / 5) * 100; }
  if (completed.length >= 10) { status = "Эксперт"; nextLevelText = "Максимальный уровень"; progressToNext = 100; }
  let topSkill = "Нет данных"; let maxVal = 0;
  if (skills.intellect > maxVal) { maxVal = skills.intellect; topSkill = "Интеллект"; }
  if (skills.deduction > maxVal) { maxVal = skills.deduction; topSkill = "Дедукция"; }
  if (skills.empathy > maxVal) { maxVal = skills.empathy; topSkill = "Эмпатия"; }
  if (skills.attention > maxVal) { maxVal = skills.attention; topSkill = "Внимание"; }
  
  const term = (typeof PSY_TERMS !== 'undefined' && PSY_TERMS.length > 0) ? PSY_TERMS[today.getDate() % PSY_TERMS.length] : { term: "Рефлексия", def: "Осознание и анализ собственных мыслей и действий." };
  const tip = (typeof PSY_TIPS !== 'undefined' && PSY_TIPS.length > 0) ? PSY_TIPS[today.getDate() % PSY_TIPS.length] : "Слушайте клиента внимательно.";

  const counters = JSON.parse(localStorage.getItem('cabinet_counters_by_date') || '{}');
  const todayStr = getTodayString();
  const todayCases = counters[todayStr] ? counters[todayStr].cases : 0;
  const goalCompleted = todayCases > 0;

  root.innerHTML = `
    <div class="card" style="margin-top: 10px;">
      <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px;">
        <div style="width: 40px; height: 40px; border-radius: 50%; background: #5a6a5e; display: flex; align-items: center; justify-content: center; font-size: 20px;">🎓</div>
        <div><div style="font-size: 11px; color: #a8b5a5; text-transform: uppercase;">Ваш статус</div><div style="font-size: 16px; color: #e8ebd9; font-weight: bold;">${status}</div></div>
        <div style="margin-left: auto; text-align: right;"><div style="font-size: 10px; color: #a8b5a5;">Лучший навык</div><div style="font-size: 12px; color: #9dcf9f;">${topSkill} (${maxVal})</div></div>
      </div>
      <div style="font-size: 10px; color: #a8b5a5; display: flex; justify-content: space-between; margin-bottom: 4px;"><span>Прогресс</span><span>${nextLevelText}</span></div>
      <div style="width: 100%; height: 6px; background: rgba(255,255,255,.1); border-radius: 3px; overflow: hidden;"><div style="height: 100%; background: #d4b872; width: ${Math.min(progressToNext, 100)}%; transition: width 0.3s;"></div></div>
    </div>
    <div class="card" style="margin-top: 10px; display: flex; justify-content: space-between; align-items: center; background: ${goalCompleted ? 'rgba(40,60,45,0.9)' : 'rgba(26,34,28,.85)'};">
      <div><div style="font-size: 11px; color: #a8b5a5; text-transform: uppercase; margin-bottom: 4px;">Цель на сегодня</div><div style="font-size: 13px; color: #e8ebd9;">Провести 1 приём</div></div>
      <div style="width: 30px; height: 30px; border-radius: 50%; background: ${goalCompleted ? '#9dcf9f' : 'transparent'}; border: 2px solid ${goalCompleted ? '#9dcf9f' : '#5a6a5e'}; display: flex; align-items: center; justify-content: center; font-size: 16px; color: #0b0d10;">${goalCompleted ? '✓' : ''}</div>
    </div>
    <div class="card" style="margin-top: 10px; border-left: 3px solid #9dcf9f;">
      <div style="font-size: 10px; color: #a8b5a5; text-transform: uppercase; margin-bottom: 4px;">Термин дня</div>
      <div style="font-size: 15px; color: #e8ebd9; font-weight: bold; margin-bottom: 6px;">${term.term}</div>
      <div style="font-size: 12px; color: #d0dac9; line-height: 1.5;">${term.def}</div>
    </div>
    <div class="card" style="margin-top: 10px; border-left: 3px solid #d4b872;">
      <div style="font-size: 10px; color: #a8b5a5; text-transform: uppercase; margin-bottom: 4px;">Совет дня</div>
      <div style="font-size: 12px; color: #d0dac9; line-height: 1.5; font-style: italic;">«${tip}»</div>
    </div>
  `;
}

function renderCaseMenu() {
  const progressData = JSON.parse(localStorage.getItem('cabinet_progress') || '{}');
  const filteredCases = Object.keys(CASES).filter(id => CASES[id].level === currentLevelFilter);
  const tabsHtml = `
    <div style="display: flex; gap: 6px; margin-bottom: 16px;">
      <button class="action" style="flex:1; margin:0; padding: 10px 5px; font-size: 12px; text-align: center; background: ${currentLevelFilter === 'easy' ? 'rgba(80,100,80,0.9)' : 'rgba(26,34,28,.85)'};" onclick="setLevel('easy')">Новичок</button>
      <button class="action" style="flex:1; margin:0; padding: 10px 5px; font-size: 12px; text-align: center; background: ${currentLevelFilter === 'medium' ? 'rgba(80,100,80,0.9)' : 'rgba(26,34,28,.85)'};" onclick="setLevel('medium')">Средний</button>
      <button class="action" style="flex:1; margin:0; padding: 10px 5px; font-size: 12px; text-align: center; background: ${currentLevelFilter === 'hard' ? 'rgba(80,100,80,0.9)' : 'rgba(26,34,28,.85)'};" onclick="setLevel('hard')">Сложный 🔒</button>
    </div>`;
  const casesHtml = filteredCases.map(id => {
    const c = CASES[id];
    let displayPercent = progressData[id] || 0;
    const isJustWon = id === lastWonCaseId;
    const showStamp = displayPercent === 100 || isJustWon;
    let stampHtml = ''; let cardClass = "case-card";
    
    if (showStamp) {
        let stampClass = "stamp-done";
        if (isJustWon) { cardClass += " card-animate"; stampClass += " stamp-animate"; setTimeout(() => { playSound('win'); vibrate('win'); }, 100); lastWonCaseId = null; }
        stampHtml = `<div class="${stampClass}">Выполнено</div>`;
    }
    
    return `<div class="${cardClass}" onclick="startCase('${id}')" style="cursor: pointer;">${stampHtml}<div class="case-card-img" style="background-image: url('${c.image}');"></div><div class="case-card-content"><div class="case-card-title">${c.title}</div><div class="case-card-info">Клиент: ${c.clientName}</div><div class="case-progress-wrap"><div class="case-progress-text"><span>ПРОГРЕСС</span><span>${displayPercent}%</span></div><div class="case-progress-bar"><div class="case-progress-fill" style="width: ${displayPercent}%;"></div></div></div></div></div>`;
  }).join('');
  root.innerHTML = `${tabsHtml}<div>${casesHtml || '<div class="card" style="text-align:center;">Пока нет дел этого уровня</div>'}</div>`;
}

function renderStudy() { 
  const completedLectures = JSON.parse(localStorage.getItem('cabinet_completed_lectures') || '[]');
  const filteredLectures = Object.keys(LECTURES).filter(id => LECTURES[id].level === currentLectureFilter);
  const tabsHtml = `
    <div style="display: flex; gap: 6px; margin-bottom: 16px;">
      <button class="action" style="flex:1; margin:0; padding: 10px 5px; font-size: 12px; text-align: center; background: ${currentLectureFilter === 'base' ? 'rgba(80,100,80,0.9)' : 'rgba(26,34,28,.85)'};" onclick="setLectureLevel('base')">Основы</button>
      <button class="action" style="flex:1; margin:0; padding: 10px 5px; font-size: 12px; text-align: center; background: ${currentLectureFilter === 'advanced' ? 'rgba(80,100,80,0.9)' : 'rgba(26,34,28,.85)'};" onclick="setLectureLevel('advanced')">Практика 🔒</button>
    </div>`;
  const lecturesHtml = filteredLectures.map(id => {
    const lec = LECTURES[id];
    const isDone = completedLectures.includes(id);
    const isJustCompleted = id === lastCompletedLectureId;
    const showStamp = isDone || isJustCompleted;
    let stampHtml = ''; let cardClass = "case-card";
    if (showStamp) {
        let stampClass = "stamp-done";
        if (isJustCompleted) { cardClass += " card-animate"; stampClass += " stamp-animate"; setTimeout(() => { playSound('win'); vibrate('win'); }, 100); lastCompletedLectureId = null; }
        stampHtml = `<div class="${stampClass}">Изучено</div>`;
    }
    return `<div class="${cardClass}" onclick="openLecture('${id}')" style="cursor: pointer;">${stampHtml}<div class="case-card-img" style="background-image: url('${lec.image}');"></div><div class="case-card-content"><div class="case-card-title">${lec.title}</div><div class="case-card-info">Лекция</div></div></div>`;
  }).join('');
  
  const glossaryBtn = `<button class="action" onclick="openGlossary()" style="text-align:center; margin-top:10px; background:rgba(212,184,114,0.2); border-color:#d4b872;">📖 Открыть глоссарий</button>`;
  
  root.innerHTML = `<div class="card"><h2 style="font-size:16px;color:#e8ebd9;margin:0 0 10px;">Библиотека</h2>${tabsHtml}<div>${lecturesHtml}</div>${glossaryBtn}</div>`;
}

function highlightTerms(html) {
  let res = html;
  for (let term in GLOSSARY) {
    const regex = new RegExp(`\\b(${term})\\b`, 'gi');
    res = res.replace(regex, `<span class="term-link" onclick="showTooltip('${term}')">$1</span>`);
  }
  return res;
}

function renderLecture() {
  const lec = LECTURES[activeLectureId];
  const completedLectures = JSON.parse(localStorage.getItem('cabinet_completed_lectures') || '[]');
  const isDone = completedLectures.includes(activeLectureId);
  let btnHtml = isDone ? `<div style="text-align:center; color:#9dcf9f; font-size:14px; margin-top:20px;">Вы уже изучили эту лекцию ✓</div>` : `<button class="action" onclick="completeLecture('${activeLectureId}')" style="margin-top:24px; text-align:center; background:rgba(80,100,80,0.9); border-color:#9dcf9f;">Завершить изучение</button>`;
  
  const highlightedContent = highlightTerms(lec.content);
  
  root.innerHTML = `<div class="card"><div style="width:100%; height:180px; background-image:url('${lec.image}'); background-size:cover; background-position:center; border-radius:8px; margin-bottom:16px; border:2px solid rgba(160,180,160,.2);"></div><h2 style="font-size:18px; color:#e8ebd9; margin:0 0 16px 0;">${lec.title}</h2><div class="lecture-content">${highlightedContent}</div>${btnHtml}</div>`;
}

function renderAchievements() {
  const unlocked = JSON.parse(localStorage.getItem('cabinet_achievements') || '[]');
  const html = ACHIEVEMENTS.map(a => {
    const isUnlocked = unlocked.includes(a.id);
    const cardClass = isUnlocked ? 'ach-card ach-unlocked' : 'ach-card ach-locked';
    const iconClass = isUnlocked ? 'ach-icon' : 'ach-icon ach-icon-locked';
    const stampHtml = isUnlocked ? `<div class="stamp-done stamp-animate ach-stamp">Получено</div>` : '';
    const titleStyle = isUnlocked ? 'color:#2b2b2b; text-transform:uppercase;' : '';
    const descStyle = isUnlocked ? 'color:#555;' : 'color:#889;';
    return `<div class="${cardClass}">${stampHtml}<div class="${iconClass}">${a.icon}</div><div class="ach-text"><div class="ach-title" style="${titleStyle}">${a.title}</div><div class="ach-desc" style="${descStyle}">${a.desc}</div></div></div>`;
  }).join('');
  root.innerHTML = `<div class="card"><h2 style="font-size:16px;color:#e8ebd9;margin:0 0 16px;">📁 Достижения</h2><div style="display:flex; flex-direction:column; gap:4px;">${html}</div></div>`;
}

function renderGlossary() {
  const html = Object.keys(GLOSSARY).map(term => `<div class="glossary-item"><div class="glossary-term">${term}</div><div class="glossary-def">${GLOSSARY[term]}</div></div>`).join('');
  root.innerHTML = `<div class="card"><h2 style="font-size:16px;color:#e8ebd9;margin:0 0 10px;">Глоссарий</h2>${html}</div>`;
}

function showTooltip(term) {
  document.getElementById('tooltip-term').innerText = term;
  document.getElementById('tooltip-def').innerText = GLOSSARY[term] || 'Определение не найдено';
  document.getElementById('tooltip-modal').style.display = 'flex';
  playSound('click');
}
function closeTooltip() { document.getElementById('tooltip-modal').style.display = 'none'; }

function buildChartHtml(data) {
  const months = ['янв','фев','мар','апр','мая','июн','июл','авг','сен','окт','ноя','дек'];
  const today = new Date(); const diffToMonday = today.getDay() === 0 ? 6 : today.getDay() - 1; const monday = new Date(today); monday.setDate(today.getDate() - diffToMonday);
  const weekDates = []; for (let i = 0; i < 7; i++) { const d = new Date(monday); d.setDate(monday.getDate() + i); weekDates.push({ dateStr: `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`, label: `${String(d.getDate()).padStart(2,'0')} ${months[d.getMonth()]}` }); }
  let maxVal = 0; weekDates.forEach(d => { const c = data[d.dateStr] ? data[d.dateStr].cases : 0; const s = data[d.dateStr] ? data[d.dateStr].study : 0; if (c > maxVal) maxVal = c; if (s > maxVal) maxVal = s; }); if (maxVal === 0) maxVal = 1;
  return weekDates.map(d => { const c = data[d.dateStr] ? data[d.dateStr].cases : 0; const s = data[d.dateStr] ? data[d.dateStr].study : 0; return `<div class="bar-col"><div class="bar-fill cases ${c === 0 ? 'zero' : ''}" style="height: ${(c/maxVal)*100}%;">${c > 0 ? `<span class="bar-val">${c}</span>` : ''}</div><div class="bar-fill study ${s === 0 ? 'zero' : ''}" style="height: ${(s/maxVal)*100}%;">${s > 0 ? `<span class="bar-val">${s}</span>` : ''}</div><div class="bar-date">${d.label}</div></div>`; }).join('');
}

function renderStats() {
  const visits = JSON.parse(localStorage.getItem('cabinet_visits') || '[]'); 
  const days = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']; 
  const skills = getSkills(); 
  const counters = JSON.parse(localStorage.getItem('cabinet_counters_by_date') || '{}'); 
  const maxSkill = 10;

  const daysHtml = days.map((day, i) => `<div class="chart-col"><div class="chart-square ${visits.includes(i) ? 'active' : ''}"></div><div class="chart-label">${day}</div></div>`).join('');
  
  const skillsHtml = `<div class="skill-row"><div class="skill-name">Интеллект</div><div class="skill-bar-bg"><div class="skill-bar-fill" style="width: ${Math.min((skills.intellect/maxSkill)*100,100)}%"></div></div><div class="skill-value">${skills.intellect}</div></div><div class="skill-row"><div class="skill-name">Дедукция</div><div class="skill-bar-bg"><div class="skill-bar-fill" style="width: ${Math.min((skills.deduction/maxSkill)*100,100)}%"></div></div><div class="skill-value">${skills.deduction}</div></div><div class="skill-row"><div class="skill-name">Эмпатия</div><div class="skill-bar-bg"><div class="skill-bar-fill" style="width: ${Math.min((skills.empathy/maxSkill)*100,100)}%"></div></div><div class="skill-value">${skills.empathy}</div></div><div class="skill-row"><div class="skill-name">Внимание</div><div class="skill-bar-bg"><div class="skill-bar-fill" style="width: ${Math.min((skills.attention/maxSkill)*100,100)}%"></div></div><div class="skill-value">${skills.attention}</div></div>`;
  
  const chartHtml = buildChartHtml(counters);
  const legendHtml = `<div class="chart-legend"><span><div class="legend-color cases"></div> Приёмы</span><span><div class="legend-color study"></div> Лекции</span></div>`;
  
  const achBtn = `<button class="action" onclick="openAchievements()" style="text-align:center; margin-top:10px; background:rgba(212,184,114,0.2); border-color:#d4b872;">🎯 Посмотреть достижения</button>`;
  
  // НОВЫЙ БЛОК НАСТРОЕК
  const settingsHtml = `
    <div class="card" style="margin-top: 20px;">
      <h2 style="font-size:14px;color:#e8ebd9;margin:0 0 15px;">⚙️ Настройки</h2>
      
      <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:15px;">
        <span style="color:#d0dac9; font-size:13px;">Громкость музыки</span>
        <input type="range" id="volume-slider" min="0" max="0.5" step="0.01" value="${bgMusicVolume}" style="width:120px; accent-color:#9dcf9f; cursor:pointer;">
      </div>
      
      <div style="display:flex; align-items:center; justify-content:space-between;">
        <span style="color:#d0dac9; font-size:13px;">Звуки и вибрация</span>
        <div id="toggle-sound-btn" onclick="toggleSound()" style="background:${soundEnabled ? '#9dcf9f' : '#333'}; border:1px solid ${soundEnabled ? '#9dcf9f' : '#555'}; width:44px; height:24px; border-radius:12px; position:relative; cursor:pointer; transition:all 0.3s;">
          <div style="position:absolute; top:2px; left:${soundEnabled ? '22px' : '2px'}; width:18px; height:18px; background:${soundEnabled ? '#0b0d10' : '#888'}; border-radius:50%; transition:all 0.3s;"></div>
        </div>
      </div>
    </div>
  `;

  root.innerHTML = `
    ${achBtn}
    <div class="card"><h2 style="font-size:14px;color:#e8ebd9;margin:0;">Дни посещений</h2><div class="week-chart">${daysHtml}</div></div>
    <div class="card"><h2 style="font-size:13px;margin:0 0 10px;">Навыки</h2>${skillsHtml}</div>
    <div class="card"><h2 style="font-size:13px;margin:0 0 10px;">Активность за неделю</h2><div class="bar-chart">${chartHtml}</div>${legendHtml}</div>
    ${settingsHtml}
    <button class="action" style="text-align:center; background: transparent; color: #c0392b; border-color: #c0392b; margin-top: 20px;" onclick="resetAllProgress()">Сбросить весь прогресс</button>
  `;

  // Привязка ползунка громкости
  setTimeout(() => {
    const slider = document.getElementById('volume-slider');
    if (slider) {
      slider.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        localStorage.setItem('cabinet_bg_volume', val);
        if (bgMusicGain) {
          bgMusicGain.gain.value = soundEnabled ? val : 0; 
        }
      });
    }
  }, 100);
}

function clientBrief() { const c = CASES[activeCaseId]; return `<div class="client-brief"><div class="label">Клиент: ${c.clientName}</div><div class="client">«${c.intro}»</div></div>`; }

function trustBarHtml() {
  let colorClass = state.trust > 50 ? '' : (state.trust > 25 ? 'low' : 'critical');
  return `<div class="trust-wrap"><div class="trust-label"><span>Доверие клиента</span><span>${state.trust}%</span></div><div class="trust-bar-bg"><div class="trust-bar-fill ${colorClass}" style="width:${state.trust}%"></div></div></div>`;
}

function renderCase() {
  if (state.failed) return renderFail();
  if (state.pendingEvent) return renderEvent();
  if (state.step === 0) return renderIntro();
  if (state.step === 1 || state.step === 2) return renderQuestion(state.step);
  if (state.step === 3) return renderVersion();
  if (state.step === 4) return renderReview();
}

function renderIntro() { 
  root.innerHTML = `${clientBrief()}<button class="action" onclick="startInterview()">Начать приём</button>`; 
}

function renderQuestion(stepNum) {
  const step = CASES[activeCaseId].steps[stepNum - 1];
  let allowedTries = step.questions.filter(q => q.clue !== null).length;
  if (allowedTries === 0) allowedTries = 1; 
  const availableQuestions = step.questions.filter(q => !state.asked.has(q.id));

  const historyHtml = state.history.map((h, i) => {
    let voiceHtml = '';
    if (i === state.history.length - 1 && !canVoice(activeCaseId)) {
      voiceHtml = `<button class="voice-lock" onclick="startCase('${TRIAL_CASE_ID}')">🔊 Озвучка — в подписке. Попробовать бесплатно в деле «Любовь-маньяк»</button>`;
    }

    return `
    <div class="card" style="margin-bottom: 8px; background: rgba(20,26,22,0.6); border-left: 2px solid #5a6a5e;">
      <div style="font-size: 11px; color: #8a9a8e; margin-bottom: 4px;">Вы спросили: ${h.q}</div>
      <div class="client" onclick="speak('${h.a.replace(/'/g, "\\'")}', '${CASES[activeCaseId].gender}')" style="cursor: pointer;" title="Нажмите, чтобы прослушать">${h.a}</div>
      ${h.clue ? `<div class="meta" style="margin-top: 8px; font-size: 12px; color: #a8b5a5;"><span style="color: #9dcf9f; font-weight: bold;">Зацепка: ${CLUE_LABELS[h.clue] || h.clue}</span></div>` : `<div class="meta" style="margin-top: 8px; font-size: 12px; color: #a8b5a5;"><span>Пустой вопрос — зацепки нет</span></div>`}
      ${voiceHtml}
    </div>
  `}).join('');

  // Передаем this, чтобы работала задержка нажатия
  const buttons = availableQuestions.map(q => `<button class="action" onclick="ask('${q.id}', this)">${q.text}</button>`).join('');
  
  root.innerHTML = `
    ${clientBrief()}
    ${trustBarHtml()}
    ${historyHtml}
    <div class="card" style="margin-top: 20px; border-top: 2px solid #4a5a50;">
      <div style="display:flex; justify-content:space-between; margin-bottom:10px;">
        <div class="client" style="font-weight: bold; color: #e8ebd9;">${step.prompt}</div>
        <div style="font-size: 11px; color: #b8c4b3;">Попыток: ${state.currentStepAsked} из ${allowedTries}</div>
      </div>
      ${buttons || '<div style="color:#a8b5a5; font-size:13px;">Вопросы на этом шаге закончились...</div>'}
    </div>
    <div style="font-size: 12px; color: #b8c4b3; margin-top: 10px; text-align: center;">Очки: ${state.score} · Зацепок: ${state.clues.size}</div>
  `;
}

function renderEvent() {
  const ev = state.pendingEvent;
  const optionsHtml = ev.options.map((opt, index) => `<button class="action" onclick="resolveEvent(${index})">${opt.text}</button>`).join('');
  root.innerHTML = `
    ${clientBrief()}
    ${trustBarHtml()}
    <div class="card" style="border-left: 3px solid #d4b872; background: rgba(26,34,28,.95);">
      <div style="font-size: 11px; color: #d4b872; text-transform: uppercase; margin-bottom: 8px;">Событие</div>
      <div class="client" style="margin-bottom: 16px;">${ev.text}</div>
      ${optionsHtml}
    </div>
  `;
}

function renderFail() {
  root.innerHTML = `
    ${clientBrief()}
    <div class="card" style="border-color: #c0392b; text-align: center;">
      <h2 style="color: #c0392b; font-size: 18px;">Приём прерван</h2>
      <p class="client">Клиент потерял доверие и ушёл. Вы не смогли установить контакт.</p>
      <button class="action" onclick="openCaseMenu()" style="margin-top: 20px; text-align: center; background: transparent; border-color: #c0392b; color: #c0392b;">Вернуться к делам</button>
    </div>
  `;
}

function renderVersion() { 
  const buttons = CASES[activeCaseId].versions.map(v => `<button class="action" onclick="chooseVersion('${v.id}')">${v.text}</button>`).join(''); 
  root.innerHTML = `
    ${clientBrief()}
    ${trustBarHtml()}
    <div class="card">
      <div class="client">Ваша версия?</div>
      ${buttons}
    </div>
    <div style="font-size: 12px; color: #b8c4b3; margin-top: 10px; text-align: center;">Очки: ${state.score} · Зацепок: ${state.clues.size}</div>
  `; 
}

function renderReview() {
  const isCorrect = state.version === CASES[activeCaseId].correctVersion;
  const text = isCorrect ? CASES[activeCaseId].reviewCorrect : CASES[activeCaseId].reviewWrong;
  
  let promoHtml = '';
  if (activeCaseId === TRIAL_CASE_ID && !hasSubscription) {
    promoHtml = `
      <div class="card" style="border-left: 3px solid #d4b872; background: rgba(40,30,10,0.5); margin-top: 14px;">
        <div style="font-size: 13px; color: #e8ebd9; text-align: center; margin-bottom: 8px;">Понравилось, как клиент говорит голосом?</div>
        <button class="action" onclick="localStorage.setItem('sub_active', '1'); location.reload();" style="text-align: center; background: transparent; border-color: #d4b872; color: #d4b872;">⭐ Оформить подписку</button>
      </div>
    `;
  }

  root.innerHTML = `
    ${clientBrief()}
    <div class="card">
      <h2>Разбор</h2>
      <p>${text}</p>
      <div style="font-size: 13px; color: #a8b5a5; margin-top: 16px; padding-top: 12px; border-top: 1px solid rgba(160,180,160,.2); text-align: center;">
        Очки: <b style="color: #e8ebd9;">${state.score}</b> · Зацепок: <b style="color: #e8ebd9;">${state.clues.size}</b> · Доверие: <b style="color: #e8ebd9;">${state.trust}%</b>
      </div>
    </div>
    ${promoHtml}
    <div class="card" style="border-left: 3px solid #c0392b; background: rgba(40,20,20,0.5);">
      <div style="font-size: 12px; color: #e8ebd9; text-align: center;">Если вы чувствуете, что вам нужна реальная поддержка — она существует.</div>
      <button class="action" style="text-align: center; background: transparent; border-color: #c0392b; color: #c0392b; margin-top: 8px;" onclick="alert('Телефон доверия: 8-800-2000-122 (бесплатно, анонимно)')">📞 Мне нужна реальная помощь</button>
    </div>
    <button class="action" onclick="finishCase()" style="text-align: center; background: rgba(80,100,80,0.9); border-color: #9dcf9f; margin-top: 10px; font-weight: bold;">Завершить сеанс</button>
  `;
}

// ============================================================================
// БЛОК 9: ЗАПУСК ПРИЛОЖЕНИЯ
// ============================================================================
trackVisit(); 
resetCase(); 
render();

// --- ВСПЛЫВАЮЩЕЕ ОКНО С ПРАВИЛАМИ ---
function showRulesModal() {
  // Если окно уже открыто, не открываем второе
  if (document.getElementById('rules-modal')) return;

  const overlay = document.createElement('div');
  overlay.id = 'rules-modal';
  overlay.className = 'achievement-overlay'; 
  overlay.style.zIndex = '10000';
  
  overlay.innerHTML = `
    <div class="card" style="max-width: 400px; width: 90%; max-height: 85vh; overflow-y: auto; background: #1a221c; border: 1px solid #9dcf9f; text-align: left;">
      <h2 style="font-size: 20px; color: #e8ebd9; margin-top: 0; text-align: center;">Добро пожаловать!</h2>
      
      <p style="font-size: 14px; color: #d0dac9; line-height: 1.6; text-align: center;">
        Вы — психолог-детектив. Ваша задача — провести интервью, собрать зацепки и раскрыть тайну клиента.
      </p>
      
      <div style="background: rgba(255,255,255,0.05); padding: 12px; border-radius: 8px; margin: 15px 0;">
        <div style="color: #9dcf9f; font-weight: bold; margin-bottom: 8px;">🔍 Как играть:</div>
        <ul style="font-size: 13px; color: #d0dac9; padding-left: 20px; margin: 0; line-height: 1.5;">
          <li>Задавайте вопросы из списка.</li>
          <li>Ищите важные «зацепки» в ответах.</li>
          <li>Следите за шкалой доверия.</li>
          <li>В конце выберите верную версию.</li>
        </ul>
      </div>
      
      <p style="font-size: 13px; color: #d4b872; font-style: italic; text-align: center;">
        🎧 Совет: на iPhone включите звук, чтобы услышать голоса клиентов.
      </p>
      
      <button class="action" style="margin-top: 10px; background: #5a6a5e; text-align: center;" onclick="document.getElementById('rules-modal').remove()">Понятно, начать!</button>
    </div>
  `;
  
  document.body.appendChild(overlay);
}

// Вызываем окно с правилами через 1.5 секунды после загрузки (когда исчезнет прелоадер)
setTimeout(showRulesModal, 1500);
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

function enterApp() {
  const titleScreen = document.getElementById('title-screen');
  if (titleScreen) {
    titleScreen.style.opacity = '0';
    setTimeout(() => {
      titleScreen.style.display = 'none';
      titleScreen.remove();
      showRulesModal();
    }, 1000);
  }
}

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
let currentGenderFilter = 'all';
let currentStatusFilter = 'all';
let lastWonCaseId = null;
let lastCompletedLectureId = null;
let achievementQueue = [];
let tutorialVisible = localStorage.getItem('cabinet_tutorial_done') !== '1';
let tutorialStage = localStorage.getItem('cabinet_tutorial_stage') || 'study';
let tutorialStepAcknowledged = {};
let lastMentorVoiceContext = '';
let tutorialCongratsCase = null;
let onboardingDone = true;
let onboardingStep = 0;

let soundEnabled = localStorage.getItem('cabinet_sound') !== 'false';
let hasSubscription = localStorage.getItem('sub_active') === '1';
const TRIAL_CASE_ID = 'maniac';

let bgMusicVolume = parseFloat(localStorage.getItem('cabinet_music_vol') || '0.05');
let sfxVolume = parseFloat(localStorage.getItem('cabinet_sfx_vol') || '1');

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
    u.lang = 'ru-RU'; u.volume = 0.9 * sfxVolume; u.rate = 0.95;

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
  } catch (e) { console.warn("Ошибка синтеза речи", e); }
}

let audioCtx = null;
let bgMusicSource = null;
let bgMusicGain = null;

function initAudio() {
  if (audioCtx) return;
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (location.protocol === 'file:') return;

    const tryUrls = ['assets/bg_music.mp3', 'bg_music.mp3'];
    const load = (idx) => {
      if (idx >= tryUrls.length) return;
      fetch(tryUrls[idx])
        .then(r => { if (!r.ok) throw new Error('404'); return r.arrayBuffer(); })
        .then(buf => audioCtx.decodeAudioData(buf))
        .then(audioBuffer => {
          bgMusicSource = audioCtx.createBufferSource();
          bgMusicSource.buffer = audioBuffer;
          bgMusicSource.loop = true;
          bgMusicGain = audioCtx.createGain();
          bgMusicGain.gain.value = soundEnabled ? bgMusicVolume : 0;
          bgMusicSource.connect(bgMusicGain);
          bgMusicGain.connect(audioCtx.destination);
          if (soundEnabled) bgMusicSource.start(0);
        })
        .catch(() => load(idx + 1));
    };
    load(0);
  } catch (e) { console.log("Аудио не поддерживается", e); }
}

function updateMusicVolume() {
  if (bgMusicGain && audioCtx) {
    bgMusicGain.gain.setValueAtTime(soundEnabled ? bgMusicVolume : 0, audioCtx.currentTime);
  }
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  localStorage.setItem('cabinet_sound', soundEnabled);
  document.getElementById('sound-btn').innerHTML = soundEnabled ? '🔊' : '🔇';
  if (soundEnabled) { 
    if (!audioCtx) initAudio(); 
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    updateMusicVolume();
  } else { 
    updateMusicVolume();
    if ('speechSynthesis' in window) speechSynthesis.cancel(); 
    stopMentorVoice();
  }
}

function playSound(type) {
  if (!soundEnabled || sfxVolume <= 0) return;
  if (!audioCtx) initAudio();
  if (!audioCtx) return;
  if (audioCtx.state === 'suspended') audioCtx.resume();

  const now = audioCtx.currentTime;
  const v = sfxVolume;

  if (type === 'click') {
    const osc = audioCtx.createOscillator(); const gain = audioCtx.createGain();
    osc.type = 'sine'; osc.frequency.setValueAtTime(600, now); osc.frequency.exponentialRampToValueAtTime(800, now + 0.04);
    gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(0.06 * v, now + 0.005); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain); gain.connect(audioCtx.destination); osc.start(now); osc.stop(now + 0.06);
  } else if (type === 'success') {
    const playNote = (f, s, d, vol) => { const o = audioCtx.createOscillator(); const g = audioCtx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f, s); g.gain.setValueAtTime(vol * v, s); g.gain.exponentialRampToValueAtTime(0.01, s + d); o.connect(g); g.connect(audioCtx.destination); o.start(s); o.stop(s + d); };
    playNote(880, now, 0.3, 0.1); playNote(1100, now + 0.08, 0.4, 0.1); 
  } else if (type === 'win') {
    const playNote = (f, s, d, vol, w) => { const o = audioCtx.createOscillator(); const g = audioCtx.createGain(); o.type = w; o.frequency.setValueAtTime(f, s); g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(vol * v, s + 0.02); g.gain.exponentialRampToValueAtTime(0.001, s + d); o.connect(g); g.connect(audioCtx.destination); o.start(s); o.stop(s + d); };
    playNote(130.81, now, 1.5, 0.15, 'sine'); playNote(523.25, now + 0.05, 0.6, 0.1, 'triangle'); playNote(659.25, now + 0.15, 0.6, 0.1, 'triangle'); playNote(783.99, now + 0.25, 0.8, 0.1, 'triangle'); playNote(1046.50, now + 0.35, 1.2, 0.15, 'triangle'); 
  } else if (type === 'error') {
    const osc = audioCtx.createOscillator(); const gain = audioCtx.createGain();
    osc.type = 'sawtooth'; osc.frequency.setValueAtTime(180, now); osc.frequency.exponentialRampToValueAtTime(100, now + 0.15);
    gain.gain.setValueAtTime(0.1 * v, now); gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
    osc.connect(gain); gain.connect(audioCtx.destination); osc.start(now); osc.stop(now + 0.2);
  } else if (type === 'empty') {
    const osc = audioCtx.createOscillator(); const gain = audioCtx.createGain();
    osc.type = 'triangle'; osc.frequency.setValueAtTime(250, now); osc.frequency.exponentialRampToValueAtTime(150, now + 0.1);
    gain.gain.setValueAtTime(0.1 * v, now); gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
    osc.connect(gain); gain.connect(audioCtx.destination); osc.start(now); osc.stop(now + 0.1);
  } else if (type === 'achievement') {
    // Спокойный восходящий аккорд (как в прежней версии)
    const playNote = (f, s, d, vol, w) => {
      const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
      o.type = w; o.frequency.setValueAtTime(f, s);
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(vol * v, s + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, s + d);
      o.connect(g); g.connect(audioCtx.destination); o.start(s); o.stop(s + d);
    };
    playNote(523.25, now, 0.35, 0.11, 'triangle');
    playNote(659.25, now + 0.09, 0.38, 0.11, 'triangle');
    playNote(783.99, now + 0.18, 0.42, 0.12, 'triangle');
    playNote(1046.50, now + 0.27, 0.65, 0.14, 'sine');
  } else if (type === 'streak') {
    // «ту-дууу»: короткий вводный + длинный мажорный аккорд
    const playNote = (f, s, d, vol, w) => {
      const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
      o.type = w; o.frequency.setValueAtTime(f, s);
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(vol * v, s + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, s + d);
      o.connect(g); g.connect(audioCtx.destination); o.start(s); o.stop(s + d);
    };
    playNote(392.00, now, 0.12, 0.16, 'triangle');
    const t2 = now + 0.11;
    playNote(523.25, t2, 0.90, 0.19, 'triangle');
    playNote(659.25, t2, 0.90, 0.17, 'triangle');
    playNote(783.99, t2, 0.90, 0.16, 'triangle');
    playNote(1046.50, t2 + 0.02, 1.10, 0.14, 'sine');
    playNote(1318.51, t2 + 0.18, 0.75, 0.08, 'sine');
  }
}

function vibrate(type) {
  if (!soundEnabled) return;

  const tg = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.HapticFeedback;
  const nav = navigator.vibrate ? navigator.vibrate.bind(navigator) : null;

  if (type === 'click') {
    if (tg) tg.impactOccurred('light');
    else if (nav) nav(10);
    return;
  }
  if (type === 'success') {
    if (tg) tg.notificationOccurred('success');
    else if (nav) nav([45, 45, 45]);
    return;
  }
  if (type === 'error') {
    if (tg) tg.notificationOccurred('error');
    else if (nav) nav([90, 50, 90]);
    return;
  }
  if (type === 'win') {
    if (tg) tg.notificationOccurred('success');
    else if (nav) nav([100, 50, 100, 50, 200]);
    return;
  }
  if (type === 'achievement') {
    if (nav) {
      nav([30, 35, 40, 35, 50, 40, 65, 45, 85, 50, 110, 55, 150]);
    } else if (tg) {
      tg.impactOccurred('light');
      setTimeout(() => tg.impactOccurred('light'), 70);
      setTimeout(() => tg.impactOccurred('medium'), 150);
      setTimeout(() => tg.impactOccurred('medium'), 250);
      setTimeout(() => tg.impactOccurred('heavy'), 360);
      setTimeout(() => tg.notificationOccurred('success'), 470);
    }
    return;
  }
  if (type === 'streak') {
    if (nav) {
      nav([70, 45, 90, 45, 120, 55, 160, 60, 210, 70, 270, 80, 340, 90, 420]);
    } else if (tg) {
      tg.impactOccurred('light');
      setTimeout(() => tg.impactOccurred('light'), 90);
      setTimeout(() => tg.impactOccurred('medium'), 180);
      setTimeout(() => tg.impactOccurred('medium'), 290);
      setTimeout(() => tg.impactOccurred('medium'), 410);
      setTimeout(() => tg.impactOccurred('heavy'), 540);
      setTimeout(() => tg.impactOccurred('heavy'), 690);
      setTimeout(() => tg.notificationOccurred('success'), 840);
    }
  }
}

// ----------------------------------------------------------------------------
// Голос наставника — предзаписанные mp3 из assets/voice/mentor/
// ----------------------------------------------------------------------------
let mentorVoiceAudio = null;

function playMentorVoice(key) {
  if (!soundEnabled || sfxVolume <= 0) return;
  if (!key) return;
  const path = `assets/voice/mentor/${key}.mp3`;
  if (mentorVoiceAudio) {
    try { mentorVoiceAudio.pause(); } catch (e) {}
    mentorVoiceAudio = null;
  }
  const audio = new Audio(path);
  audio.volume = Math.min(1, 0.9 * sfxVolume);
  mentorVoiceAudio = audio;
  audio.play().catch(() => {
    // Файла нет — тихо игнорируем, текст остаётся на экране
  });
}

function stopMentorVoice() {
  if (mentorVoiceAudio) {
    try { mentorVoiceAudio.pause(); mentorVoiceAudio.currentTime = 0; } catch (e) {}
    mentorVoiceAudio = null;
  }
}


// ============================================================================
// БЛОК 4: УТИЛИТЫ, ДАННЫЕ, СОБЫТИЯ И 6 СФЕР ДИАГНОСТИКИ
// ============================================================================
const EVENTS = [
  { id: 'silence', text: 'Клиент внезапно замолкает и отводит взгляд в сторону.', options: [ { text: 'Сделать паузу и дать время', effect: 10 }, { text: 'Сразу задать следующий вопрос', effect: -10 }, { text: 'Мягко спросить: «О чём вы сейчас думаете?»', effect: 5 } ]},
  { id: 'cry', text: 'Клиент начинает плакать, закрывая лицо руками.', options: [ { text: 'Молча предложить воду и салфетки', effect: 10 }, { text: 'Сказать: «Успокойтесь, возьмите себя в руки»', effect: -15 }, { text: 'Спросить: «Что именно вызвало эти слёзы?»', effect: 5 } ]},
  { id: 'angry', text: 'Клиент злится и повышает голос: «Вы меня вообще слушаете?!»', options: [ { text: 'Признать право злиться: «Я вижу, вам больно»', effect: 10 }, { text: 'Начать спорить и защищаться', effect: -20 }, { text: 'Молча перевести тему на другой вопрос', effect: -5 } ]},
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

const DIAGNOSIS_SPHERES = [
  { id: 'emotions', title: 'Эмоции', icon: '💓', clues: ['boredom','anxiety','apathy','dopamine_loss','manic_obsession','safety_need','lack_of_passion','emotional_distance'] },
  { id: 'behavior', title: 'Поведение', icon: '🔄', clues: ['avoidance','newness','routine','control','passive','isolation','performance','toxic_masculinity','rescue'] },
  { id: 'relations', title: 'Отношения', icon: '🔗', clues: ['idealization','idealization_partial','jealousy','karpman','loss_of_self','public_image','manipulation'] },
  { id: 'defense', title: 'Защита', icon: '🛡️', clues: ['devaluation','grandiosity','external_locus','failure_projection','devaluation_of_success','subject','lack_of_empathy'] },
  { id: 'body', title: 'Тело / Темп.', icon: '🩺', clues: ['somatic','choleric','unbalanced','pedantic'] },
  { id: 'motives', title: 'Мотивы', icon: '🧭', clues: ['motive_stimulus','lack_of_goal','responsibility','info_deficit','impostor_syndrome','perfectionism'] }
];

function getClueSphere(clueKey) {
  for (const sphere of DIAGNOSIS_SPHERES) {
    if (sphere.clues.includes(clueKey)) return sphere.id;
  }
  return 'motives';
}

function getCaseDiagnosisStats(caseId) {
  const c = CASES[caseId];
  const allCaseClues = new Set();
  c.steps.forEach(s => s.questions.forEach(q => { if (q.clue) allCaseClues.add(q.clue); }));
  const foundClues = (activeCaseId === caseId && state) ? state.clues : new Set();

  return DIAGNOSIS_SPHERES.map(sp => {
    const total = [...allCaseClues].filter(cl => sp.clues.includes(cl)).length;
    const found = [...foundClues].filter(cl => sp.clues.includes(cl) && allCaseClues.has(cl)).length;
    return { ...sp, total, found };
  });
}

function resetCase() { 
  state = { step: 0, score: 0, clues: new Set(), history: [], asked: new Set(), version: null, currentStepAsked: 0, trust: 100, pendingEvent: null, usedEvents: new Set(), eventsTriggered: 0, failed: false, readyForVersion: false, hintUsed: false, emptyAsked: 0 }; 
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
// ============================================================================
// ============================================================================
// ============================================================================
// БЛОК 5: СИСТЕМА ДОСТИЖЕНИЙ
// ============================================================================
function getAchievementMetrics() {
  const completedCases = JSON.parse(localStorage.getItem('cabinet_completed_cases') || '[]');
  const completedLectures = JSON.parse(localStorage.getItem('cabinet_completed_lectures') || '[]');
  const skills = getSkills();
  const counters = JSON.parse(localStorage.getItem('cabinet_counters_by_date') || '{}');
  const goalDays = Object.values(counters).filter(c => c && c.cases > 0).length;
  const progressData = JSON.parse(localStorage.getItem('cabinet_progress') || '{}');
  const perfectCases = Object.values(progressData).filter(p => p === 100).length;
  const mediumCases = completedCases.filter(id => CASES[id] && CASES[id].level === 'medium').length;
  const hour = new Date().getHours();
  if (hour >= 3 && hour < 5) localStorage.setItem('cabinet_night_ach', '1');
  const night = localStorage.getItem('cabinet_night_ach') === '1' ? 1 : 0;
  const perfectStreak = localStorage.getItem('cabinet_perfect_streak') === '1' ? 1 : 0;

  return {
    completedCases: completedCases.length,
    perfectCases,
    completedLectures: completedLectures.length,
    night,
    perfectStreak,
    skill_intellect: skills.intellect || 0,
    skill_deduction: skills.deduction || 0,
    skill_empathy: skills.empathy || 0,
    skill_attention: skills.attention || 0,
    goalDays,
    mediumCases
  };
}

function checkAchievements() {
  let unlocked = JSON.parse(localStorage.getItem('cabinet_achievements') || '[]');
  let newUnlocked = false;
  const metrics = getAchievementMetrics();

  const addAch = (id) => {
    if (!unlocked.includes(id)) {
      unlocked.push(id);
      if (!achievementQueue.includes(id)) achievementQueue.push(id);
      newUnlocked = true;
    }
  };

  ACHIEVEMENTS.forEach(a => {
    const val = metrics[a.metric] || 0;
    const target = a.target || 1;
    if (val >= target) addAch(a.id);
  });
  
  if (newUnlocked) {
    localStorage.setItem('cabinet_achievements', JSON.stringify(unlocked));
    playSound('success');
    vibrate('success');
  }
}

function spawnAchievementConfetti(container) {
  const colors = ['#f7e6b5', '#e3ca91', '#d4b872', '#c2a25e', '#ffd98a', '#fff3d6'];
  const count = 38;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = 'ach-particle';
    const angle = (Math.PI * 2 * i) / count + (Math.random() * 0.5 - 0.25);
    const dist = 80 + Math.random() * 150;
    p.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    p.style.setProperty('--dy', `${Math.sin(angle) * dist - 26}px`);
    p.style.setProperty('--rot', `${Math.random() * 540 - 270}deg`);
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = `${Math.random() * 0.16}s`;
    p.style.animationDuration = `${1.1 + Math.random() * 0.5}s`;
    if (i % 3 === 0) p.style.borderRadius = '50%';
    if (i % 5 === 0) { p.style.width = '7px'; p.style.height = '13px'; }
    container.appendChild(p);
  }
}

function playStampSound() {
  if (!soundEnabled || !audioCtx || sfxVolume <= 0) return;
  const now = audioCtx.currentTime;
  const v = sfxVolume;

  const o1 = audioCtx.createOscillator(); const g1 = audioCtx.createGain();
  o1.type = 'sine';
  o1.frequency.setValueAtTime(150, now);
  o1.frequency.exponentialRampToValueAtTime(46, now + 0.2);
  g1.gain.setValueAtTime(0.32 * v, now);
  g1.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
  o1.connect(g1); g1.connect(audioCtx.destination);
  o1.start(now); o1.stop(now + 0.26);

  const o2 = audioCtx.createOscillator(); const g2 = audioCtx.createGain();
  o2.type = 'triangle';
  o2.frequency.setValueAtTime(940, now + 0.004);
  g2.gain.setValueAtTime(0.14 * v, now + 0.004);
  g2.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
  o2.connect(g2); g2.connect(audioCtx.destination);
  o2.start(now + 0.004); o2.stop(now + 0.38);
}

function vibrateStamp() {
  if (!soundEnabled) return;
  const tg = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.HapticFeedback;
  const nav = navigator.vibrate ? navigator.vibrate.bind(navigator) : null;
  if (nav) {
    nav([40, 28, 150, 40, 220, 60, 150]);
  } else if (tg) {
    tg.impactOccurred('heavy');
    setTimeout(() => tg.impactOccurred('heavy'), 80);
    setTimeout(() => tg.impactOccurred('heavy'), 230);
    setTimeout(() => tg.impactOccurred('heavy'), 420);
    setTimeout(() => tg.notificationOccurred('success'), 520);
  }
}

function showNextAchievement() {
  if (achievementQueue.length === 0) return;
  const achId = achievementQueue[0];
  const ach = ACHIEVEMENTS.find(a => a.id === achId);
  if (!ach) { achievementQueue.shift(); return showNextAchievement(); }

  playSound('achievement');
  vibrate('achievement');

  const overlay = document.createElement('div');
  overlay.className = 'achievement-overlay';
  overlay.innerHTML = `
    <div class="ach-popup-card">
      <div class="ach-confetti-layer" id="ach-confetti-layer"></div>
      <div class="ach-done-pill">Получено</div>
      <div class="ach-badge-icon">${ach.icon}</div>
      <div class="ach-title">${ach.title}</div>
      <div class="ach-desc">${ach.desc}</div>
      <button class="action btn-primary ach-btn" onclick="closeAchievementPopup()">Отлично!</button>
    </div>
  `;
  document.body.appendChild(overlay);

  setTimeout(() => {
    playStampSound();
    vibrateStamp();
    const layer = overlay.querySelector('#ach-confetti-layer');
    if (layer) spawnAchievementConfetti(layer);
  }, 1250);
}

function closeAchievementPopup() {
  playSound('click');
  vibrate('click');
  const overlay = document.querySelector('.achievement-overlay');
  if (overlay) overlay.remove();
  achievementQueue.shift();
  if (achievementQueue.length > 0) { setTimeout(showNextAchievement, 320); } else { render(); }
}

// ============================================================================
// БЛОК 6: НАВИГАЦИЯ И УПРАВЛЕНИЕ ЭКРАНАМИ
// ============================================================================
document.addEventListener("DOMContentLoaded", () => { 
  document.getElementById('sound-btn').innerHTML = soundEnabled ? '🔊' : '🔇'; 
  checkAchievements();
  
  const btnSettings = document.getElementById('btn-bottom-settings');
  if (btnSettings) {
    btnSettings.addEventListener('click', openSettings);
    btnSettings.addEventListener('touchstart', function(e) { e.preventDefault(); openSettings(); }, { passive: false });
  }
});
document.addEventListener("click", () => { if (!audioCtx && soundEnabled) initAudio(); }, { once: true });

function isTutorialLocked() {
  return tutorialVisible && !tutorialCongratsCase && !(state && state.failed);
}

function render() {
  stopMentorVoice();
  document.querySelectorAll('.app-wrapper > .mentor-box').forEach(el => el.remove());

  if (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.BackButton) {
    const tg = window.Telegram.WebApp;
    if (view === 'home') {
      tg.BackButton.hide();
    } else {
      tg.BackButton.show();
      tg.BackButton.offClick();
      tg.BackButton.onClick(() => {
        if (isTutorialLocked()) return;
        if (view === 'case') { if (activeCaseId !== null) openCaseMenu(); else goHome(); }
        else if (view === 'study') goHome();
        else if (view === 'lecture') openStudy();
        else if (view === 'stats') goHome();
        else if (view === 'settings') goHome();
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
        if (activeCaseId !== null) { backBtn.innerHTML = '← К делам'; backBtn.onclick = () => { if (!isTutorialLocked()) openCaseMenu(); }; }
        else { backBtn.innerHTML = '← В меню'; backBtn.onclick = () => { if (!isTutorialLocked()) goHome(); }; }
      }
      else if (view === 'study') { backBtn.innerHTML = '← В меню'; backBtn.onclick = goHome; }
      else if (view === 'lecture') { backBtn.innerHTML = '← К лекциям'; backBtn.onclick = openStudy; }
      else if (view === 'stats') { backBtn.innerHTML = '← В меню'; backBtn.onclick = goHome; }
      else if (view === 'settings') { backBtn.innerHTML = '← В меню'; backBtn.onclick = goHome; }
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
  else if (view === 'settings') renderSettings();

  const wrapper = document.querySelector('.app-wrapper');
  const mentorEl = root.querySelector('.mentor-box');
  if (wrapper) {
    const shouldLock = tutorialVisible && !tutorialCongratsCase && !(state && state.failed) && !!mentorEl;
    if (mentorEl) {
      wrapper.appendChild(mentorEl);
      wrapper.classList.add('mentor-active');
      wrapper.classList.toggle('tutorial-lock', shouldLock);

      // Озвучка наставника — только если не заблокировано и контекст изменился
      const blocked =
        document.getElementById('title-screen') ||
        document.querySelector('.achievement-overlay');

      const vkey = mentorEl.getAttribute('data-voice-key');

      if (blocked) {
        // Не озвучиваем, пока открыта заставка или любая модалка
        lastMentorVoiceContext = '';
      } else if (vkey) {
        const contextKey = [
          vkey, view, activeCaseId || '',
          state ? state.step : 0,
          state && state.readyForVersion ? 'r' : '',
          state && state.pendingEvent ? state.pendingEvent.id : '',
          tutorialCongratsCase || '',
          state ? state.clues.size : 0,
          state ? (state.emptyAsked || 0) : 0
        ].join('|');

        if (contextKey !== lastMentorVoiceContext) {
          lastMentorVoiceContext = contextKey;
          setTimeout(() => playMentorVoice(vkey), 300);
        }
      }
    } else {
      wrapper.classList.remove('mentor-active');
      wrapper.classList.remove('tutorial-lock');
    }
  }

  applyTutorialHighlight();

  setTimeout(() => {
    if (achievementQueue.length > 0) showNextAchievement();
    applyTutorialHighlight();
  }, 500);
}

function goHome() { if (isTutorialLocked()) return; playSound('click'); view = 'home'; activeCaseId = null; activeLectureId = null; resetCase(); render(); }
function openCaseMenu() { if (isTutorialLocked() && tutorialStage !== 'case_list') return; playSound('click'); view = 'case'; activeCaseId = null; render(); }
function openStudy() { if (isTutorialLocked()) return; playSound('click'); view = 'study'; activeLectureId = null; render(); }
function openAchievements() { if (isTutorialLocked()) return; playSound('click'); view = 'achievements'; render(); }
function openGlossary() { if (isTutorialLocked()) return; playSound('click'); view = 'glossary'; render(); }
function openStats() { if (isTutorialLocked()) return; playSound('click'); view = 'stats'; render(); }
function openSettings() { if (isTutorialLocked()) return; playSound('click'); view = 'settings'; render(); }

function setLevel(level) { if (isTutorialLocked()) return; playSound('click'); currentLevelFilter = level; renderCaseMenu(); }
function setGenderFilter(g) { if (isTutorialLocked()) return; playSound('click'); currentGenderFilter = g; renderCaseMenu(); }
function setStatusFilter(s) { if (isTutorialLocked()) return; playSound('click'); currentStatusFilter = s; renderCaseMenu(); }
function setLectureLevel(level) { if (isTutorialLocked()) return; playSound('click'); currentLectureFilter = level; renderStudy(); }

function openFilterModal(type) {
  if (isTutorialLocked()) return;
  playSound('click');
  const modal = document.getElementById('filter-modal');
  const title = document.getElementById('filter-modal-title');
  const opts = document.getElementById('filter-modal-options');

  let options = [];
  let current = '';

  if (type === 'gender') {
    title.innerText = 'ПОЛ КЛИЕНТА';
    current = currentGenderFilter;
    options = [
      { val: 'all', label: 'Любой' },
      { val: 'female', label: 'Женщина' },
      { val: 'male', label: 'Мужчина' }
    ];
  } else if (type === 'status') {
    title.innerText = 'СОСТОЯНИЕ ДЕЛА';
    current = currentStatusFilter;
    options = [
      { val: 'all', label: 'Любое' },
      { val: 'todo', label: 'В работе' },
      { val: 'done', label: 'Раскрыто (100%)' }
    ];
  }

  opts.innerHTML = options.map(o => 
    `<button class="filter-option-item ${o.val === current ? 'selected' : ''}" onclick="selectFilterOption('${type}', '${o.val}')">${o.label}</button>`
  ).join('');

  modal.style.display = 'flex';
}

function selectFilterOption(type, val) {
  playSound('click');
  if (type === 'gender') currentGenderFilter = val;
  if (type === 'status') currentStatusFilter = val;
  closeFilterModal();
  renderCaseMenu();
}

function closeFilterModal() {
  const modal = document.getElementById('filter-modal');
  if (modal) modal.style.display = 'none';
}

function startCase(caseId) {
  if (tutorialVisible && !tutorialCongratsCase && caseId !== 'opozdavshiy' && caseId !== TRIAL_CASE_ID) {
    alert("Во время обучения доступно только дело «Опаздывающий жених». Завершите обучение или нажмите «Отказаться от обучения».");
    return;
  }

  const c = CASES[caseId];
  if (c.level === 'hard' && !localStorage.getItem('cabinet_subscription')) {
    if(confirm("Дела уровня «Сложный» доступны по подписке. Перейти к оформлению?")) { alert("Это демо-версия. Здесь могла бы быть оплата."); }
    return;
  }
  playSound('click'); activeCaseId = caseId; resetCase(); render(); 
}

function openLecture(lectureId) {
  if (isTutorialLocked()) return;
  const lec = LECTURES[lectureId];
  if (lec.level === 'advanced' && !localStorage.getItem('cabinet_subscription')) {
    if(confirm("Эта лекция доступна по подписке. Перейти к оформлению?")) { alert("Это демо-версия. Здесь могла бы быть оплата."); }
    return;
  }
  playSound('click'); activeLectureId = lectureId; view = 'lecture'; render();
}

// ============================================================================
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
  
  if (btn) { btn.style.transform = 'scale(0.96)'; btn.style.opacity = '0.7'; btn.style.transition = 'all 0.15s'; }

  setTimeout(() => {
    playSound('click'); state.asked.add(qid); state.score += q.score || 0; 
    if (!q.clue) state.emptyAsked = (state.emptyAsked || 0) + 1;
    if (q.clue) { state.clues.add(q.clue); playSound('success'); } else { playSound('empty'); }
    if (q.skill) addSkill(q.skill, q.id);
    
    state.history.push({ q: q.text, a: q.answer, clue: q.clue });
    state.currentStepAsked += 1;

    let eventTriggered = false;
    if (Math.random() < 0.3 && !state.pendingEvent) {
      let availableEvents = EVENTS.filter(e => !state.usedEvents.has(e.id));
      if (availableEvents.length > 0) {
        let ev = availableEvents[Math.floor(Math.random() * availableEvents.length)];
        state.pendingEvent = ev; state.usedEvents.add(ev.id); state.eventsTriggered++; eventTriggered = true;
      }
    }

    let allowedTries = step.questions.filter(question => question.clue !== null).length;
    if (allowedTries === 0) allowedTries = 1;
    
    if (!eventTriggered && state.currentStepAsked >= allowedTries) {
      if (state.step === 2) {
        state.readyForVersion = true;
      } else {
        state.step += 1;
      }
      state.currentStepAsked = 0;
    }
    
    render();
    if (canVoice(activeCaseId)) { setTimeout(() => { speak(q.answer, CASES[activeCaseId].gender); }, 50); }
  }, 150);
}

function useSupervision() {
  if (isTutorialLocked()) return;
  if (state.score < 2) {
    alert("Недостаточно очков для консультации супервизора (нужно 2 очка).");
    return;
  }
  state.score -= 2;
  playSound('click');

  const diag = getCaseDiagnosisStats(activeCaseId);
  const incomplete = diag.filter(s => s.total > 0 && s.found < s.total);
  let msg = "🧭 Совет супервизора: ";
  if (incomplete.length > 0) {
    const names = incomplete.map(s => `«${s.title}»`).join(', ');
    msg += `обратите внимание на сферы ${names}. Там ещё остались скрытые зацепки.`;
  } else {
    msg += "вы собрали все доступные зацепки. Можно уверенно переходить к выбору версии!";
  }
  alert(msg);
  render();
}

function goToVersion() {
  playSound('click');
  state.readyForVersion = false;
  state.step = 3;
  render();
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
  if (state.currentStepAsked >= allowedTries) { 
    if (state.step === 2) state.readyForVersion = true;
    else state.step += 1;
    state.currentStepAsked = 0; 
  }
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

    if (missing === 0 && (state.emptyAsked || 0) === 0) {
      localStorage.setItem('cabinet_perfect_streak', '1');
    }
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

function pluralStreakDays(n) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'день';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'дня';
  return 'дней';
}

function getWeekStripForStreak() {
  const dates = new Set(JSON.parse(localStorage.getItem('cabinet_streak_dates') || '[]'));
  const dayNames = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  const today = new Date();
  const result = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    const str = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    result.push({
      label: dayNames[d.getDay()],
      dateStr: str,
      isToday: i === 0,
      completed: dates.has(str)
    });
  }
  return result;
}

function registerStreakVisit() {
  let dates = JSON.parse(localStorage.getItem('cabinet_streak_dates') || '[]');
  const today = getTodayString();
  if (!dates.includes(today)) {
    dates.push(today);
    localStorage.setItem('cabinet_streak_dates', JSON.stringify(dates));
  }
  const set = new Set(dates);
  let streak = 0;
  let d = new Date();
  while (set.has(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`)) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return { streak, week: getWeekStripForStreak() };
}

function spawnStreakSnow(container) {
  const flakes = ['❄', '❅', '❆'];
  for (let i = 0; i < 22; i++) {
    const s = document.createElement('span');
    s.className = 'snowflake';
    if (i % 5 === 0) s.classList.add('ice');
    s.textContent = flakes[i % flakes.length];
    s.style.setProperty('--x', `${4 + Math.random() * 92}%`);
    s.style.setProperty('--sz', `${7 + Math.random() * 8}px`);
    s.style.setProperty('--dur', `${7 + Math.random() * 6}s`);
    s.style.setProperty('--delay', `${Math.random() * 6}s`);
    s.style.setProperty('--drift', `${-26 + Math.random() * 52}px`);
    container.appendChild(s);
  }
}

function spawnStreakIcicles(container) {
  const count = 24;
  for (let i = 0; i < count; i++) {
    const ic = document.createElement('span');
    ic.className = 'icicle';
    const w = 5 + Math.random() * 8;
    const h = 14 + Math.random() * 50;
    ic.style.left = `${(i + 0.35 + Math.random() * 0.3) * (100 / count)}%`;
    ic.style.width = `${w}px`;
    ic.style.height = `${h}px`;
    ic.style.animationDelay = `${(Math.random() * 4).toFixed(2)}s`;
    ic.style.animationDuration = `${(2.8 + Math.random() * 2.4).toFixed(2)}s`;
    ic.style.setProperty('--drip-delay', `${(Math.random() * 4).toFixed(2)}s`);
    ic.style.setProperty('--drip-dur', `${(3.2 + Math.random() * 2.6).toFixed(2)}s`);
    container.appendChild(ic);
  }
}

function spawnStreakGarland(garlandEl, lightEl) {
  const bulbCount = 13;
  for (let i = 0; i < bulbCount; i++) {
    const t = i / (bulbCount - 1);
    const quadY = (1 - t) * (1 - t) * 4 + 2 * (1 - t) * t * 46 + t * t * 4;

    const bulb = document.createElement('span');
    bulb.className = 'garland-bulb';
    bulb.style.left = `${t * 100}%`;
    bulb.style.top = `${quadY + 2}px`;
    const dur = (1.6 + Math.random() * 1.3).toFixed(2);
    const del = (Math.random() * 1.8).toFixed(2);
    bulb.style.animationDuration = `${dur}s`;
    bulb.style.animationDelay = `${del}s`;
    garlandEl.appendChild(bulb);

    const spot = document.createElement('span');
    spot.className = 'garland-spot';
    spot.style.left = `${t * 100}%`;
    spot.style.top = `${quadY + 8}px`;
    spot.style.animationDuration = `${dur}s`;
    spot.style.animationDelay = `${del}s`;
    lightEl.appendChild(spot);
  }
}

function showStreakModal(streak, week, onClose) {
  const old = document.querySelector('.streak-overlay');
  if (old) old.remove();

  const chairSvg = `
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M9 5h14a3 3 0 0 1 3 3v7H6V8a3 3 0 0 1 3-3z"/>
      <rect x="4" y="13" width="4" height="8" rx="2"/>
      <rect x="24" y="13" width="4" height="8" rx="2"/>
      <rect x="6" y="17" width="20" height="6" rx="2"/>
      <rect x="8" y="23" width="3" height="5" rx="1"/>
      <rect x="21" y="23" width="3" height="5" rx="1"/>
    </svg>
  `;

  const snowflakeSvg = `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none">
        <g>
          <line x1="50" y1="50" x2="50" y2="10"/>
          <line x1="50" y1="24" x2="43" y2="31"/>
          <line x1="50" y1="24" x2="57" y2="31"/>
          <line x1="50" y1="34" x2="44" y2="40"/>
          <line x1="50" y1="34" x2="56" y2="40"/>
        </g>
        <g transform="rotate(60 50 50)">
          <line x1="50" y1="50" x2="50" y2="10"/>
          <line x1="50" y1="24" x2="43" y2="31"/>
          <line x1="50" y1="24" x2="57" y2="31"/>
          <line x1="50" y1="34" x2="44" y2="40"/>
          <line x1="50" y1="34" x2="56" y2="40"/>
        </g>
        <g transform="rotate(120 50 50)">
          <line x1="50" y1="50" x2="50" y2="10"/>
          <line x1="50" y1="24" x2="43" y2="31"/>
          <line x1="50" y1="24" x2="57" y2="31"/>
          <line x1="50" y1="34" x2="44" y2="40"/>
          <line x1="50" y1="34" x2="56" y2="40"/>
        </g>
        <g transform="rotate(180 50 50)">
          <line x1="50" y1="50" x2="50" y2="10"/>
          <line x1="50" y1="24" x2="43" y2="31"/>
          <line x1="50" y1="24" x2="57" y2="31"/>
          <line x1="50" y1="34" x2="44" y2="40"/>
          <line x1="50" y1="34" x2="56" y2="40"/>
        </g>
        <g transform="rotate(240 50 50)">
          <line x1="50" y1="50" x2="50" y2="10"/>
          <line x1="50" y1="24" x2="43" y2="31"/>
          <line x1="50" y1="24" x2="57" y2="31"/>
          <line x1="50" y1="34" x2="44" y2="40"/>
          <line x1="50" y1="34" x2="56" y2="40"/>
        </g>
        <g transform="rotate(300 50 50)">
          <line x1="50" y1="50" x2="50" y2="10"/>
          <line x1="50" y1="24" x2="43" y2="31"/>
          <line x1="50" y1="24" x2="57" y2="31"/>
          <line x1="50" y1="34" x2="44" y2="40"/>
          <line x1="50" y1="34" x2="56" y2="40"/>
        </g>
        <circle cx="50" cy="50" r="4" fill="currentColor" stroke="none"/>
      </g>
    </svg>
  `;

  const overlay = document.createElement('div');
  overlay.className = 'streak-overlay';

  const daysHtml = week.map(day => `
    <div class="streak-day ${day.isToday ? 'is-today' : ''} ${day.completed ? 'done' : ''}">
      <div class="streak-day-label">${day.label}</div>
      <div class="streak-day-mark">${chairSvg}</div>
    </div>
  `).join('');

  overlay.innerHTML = `
    <div class="streak-card">
      <div class="streak-snow-layer" id="streak-snow-layer"></div>
      <div class="streak-garland-light" id="streak-garland-light"></div>
      <div class="streak-icicles" id="streak-icicles"></div>
      <div class="streak-garland" id="streak-garland">
        <svg class="garland-wire" viewBox="0 0 400 40" preserveAspectRatio="none">
          <path d="M0 4 Q200 46 400 4" fill="none" stroke="rgba(255,220,150,0.65)" stroke-width="2"/>
        </svg>
      </div>

      <div class="streak-emblem">
        <div class="streak-emblem-glow"></div>
        <div class="streak-snowflake">${snowflakeSvg}</div>
      </div>

      <div class="streak-number">${streak}</div>
      <div class="streak-subtitle">${pluralStreakDays(streak)} в ударе</div>

      <div class="streak-message">Так зарождается ударный режим! Завершайте приёмы каждый день, чтобы поддерживать пламя практики.</div>

      <div class="streak-week">${daysHtml}</div>

      <button class="streak-btn" id="streak-continue-btn">Завтра в то же время?</button>
    </div>
  `;

  document.body.appendChild(overlay);

  const snowLayer = overlay.querySelector('#streak-snow-layer');
  if (snowLayer) spawnStreakSnow(snowLayer);

  const icLayer = overlay.querySelector('#streak-icicles');
  if (icLayer) spawnStreakIcicles(icLayer);

  const garlandEl = overlay.querySelector('#streak-garland');
  const glightEl = overlay.querySelector('#streak-garland-light');
  if (garlandEl && glightEl) spawnStreakGarland(garlandEl, glightEl);

  playSound('streak');
  vibrate('streak');

  setTimeout(() => vibrate('win'), 620);
  setTimeout(() => vibrate('success'), 1150);
  setTimeout(() => vibrate('win'), 1600);

  // Печать красного кресла сегодняшнего дня: удар через ~1.25 с + вибрация-потряхивание
  setTimeout(() => {
    playStampSound();
    vibrateStamp();
  }, 1250);

  const btn = overlay.querySelector('#streak-continue-btn');
  btn.addEventListener('click', () => {
    playSound('click');
    vibrate('click');
    overlay.remove();
    if (typeof onClose === 'function') onClose();
  });
}

function finishCase() {
  playSound('click');
  lastWonCaseId = activeCaseId;
  const finishedId = activeCaseId;

  checkAchievements();

  if (tutorialVisible && (finishedId === 'opozdavshiy' || finishedId === TRIAL_CASE_ID)) {
    tutorialCongratsCase = finishedId;
    tutorialStage = 'done';
    localStorage.setItem('cabinet_tutorial_stage', 'done');
  }

  // Серия всегда учитывается (дата добавляется в cabinet_streak_dates)
  const streakInfo = registerStreakVisit();

  // А показываем модалку только один раз в день
  const today = getTodayString();
  const lastShown = localStorage.getItem('cabinet_streak_shown_date') || '';

  if (lastShown !== today) {
    localStorage.setItem('cabinet_streak_shown_date', today);
    showStreakModal(streakInfo.streak, streakInfo.week, () => {
      openCaseMenu();
    });
  } else {
    openCaseMenu();
  }
}

function disableTutorial() {
  tutorialVisible = false;
  tutorialCongratsCase = null;
  localStorage.setItem('cabinet_tutorial_done', '1');
  const wrapper = document.querySelector('.app-wrapper');
  if (wrapper) {
    wrapper.classList.remove('tutorial-lock');
    wrapper.classList.remove('mentor-active');
  }
  document.querySelectorAll('.app-wrapper > .mentor-box').forEach(el => el.remove());
  render();
}

function enableTutorial() {
  tutorialVisible = true;
  tutorialStage = 'study';
  tutorialCongratsCase = null;
  localStorage.removeItem('cabinet_tutorial_done');
  localStorage.setItem('cabinet_tutorial_stage', 'study');
  alert("Обучение с наставником включено!");
  render();
}

function finishTutorialCongrats() {
  tutorialCongratsCase = null;
  tutorialVisible = false;
  localStorage.setItem('cabinet_tutorial_done', '1');
  render();
}

function updateMusicVolumeFromSlider(val) {
  bgMusicVolume = parseFloat(val);
  localStorage.setItem('cabinet_music_vol', bgMusicVolume);
  updateMusicVolume();
  const label = document.getElementById('music-vol-val');
  if (label) label.innerText = Math.round(bgMusicVolume * 100) + '%';
}

function updateSfxVolumeFromSlider(val) {
  sfxVolume = parseFloat(val);
  localStorage.setItem('cabinet_sfx_vol', sfxVolume);
  playSound('click');
  const label = document.getElementById('sfx-vol-val');
  if (label) label.innerText = Math.round(sfxVolume * 100) + '%';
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
  const maxSkill = 10;

  root.innerHTML = `
    <div class="menu-grid" style="margin-bottom: 14px;">
      <div class="menu-card" id="btn-menu-case">
        <strong>Приём</strong><span>Выбрать дело</span>
      </div>
      <div class="menu-card" id="btn-menu-study">
        <strong>Изучаю</strong><span>Лекции и теория</span>
      </div>
    </div>

    <div class="card">
      <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px;">
        <div style="width: 42px; height: 42px; border-radius: 50%; background: radial-gradient(circle at 30% 30%, #3c4a3f, #1f2822); border: 1.5px solid #d4b872; display: flex; align-items: center; justify-content: center; font-size: 20px; box-shadow: 0 0 0 3px rgba(212,184,114,0.08);">🎓</div>
        <div><div style="font-size: 10px; color: #b7a889; text-transform: uppercase; letter-spacing: 0.7px; font-family: 'Inter', Arial, sans-serif;">Ваш статус</div><div style="font-size: 17px; color: #f5efe4; font-weight: 600; font-family: 'Playfair Display', Georgia, serif;">${status}</div></div>
        <div style="margin-left: auto; text-align: right;"><div style="font-size: 10px; color: #b7a889; font-family: 'Inter', Arial, sans-serif;">Лучший навык</div><div style="font-size: 12px; color: #9fdca9; font-family: 'Inter', Arial, sans-serif; font-weight: 600;">${topSkill} (${maxVal})</div></div>
      </div>
      <div style="font-size: 10px; color: #a8b5a5; display: flex; justify-content: space-between; margin-bottom: 5px; font-family: 'Inter', Arial, sans-serif;"><span>Прогресс</span><span>${nextLevelText}</span></div>
      <div style="width: 100%; height: 6px; background: rgba(255,255,255,.08); border-radius: 4px; overflow: hidden;"><div style="height: 100%; background: linear-gradient(90deg, #c2a25e, #e3ca91); width: ${Math.min(progressToNext, 100)}%; transition: width 0.3s;"></div></div>
    </div>

    <div class="card" style="display: flex; justify-content: space-between; align-items: center; background: ${goalCompleted ? 'rgba(35,54,40,0.88)' : 'rgba(24,30,26,.86)'}; border-color: ${goalCompleted ? 'rgba(143,201,154,0.45)' : 'rgba(212,184,114,0.16)'};">
      <div><div style="font-size: 10px; color: #b7a889; text-transform: uppercase; margin-bottom: 3px; font-family: 'Inter', Arial, sans-serif;">Цель на сегодня</div><div style="font-size: 13.5px; color: #f0ece2;">Провести 1 приём</div></div>
      <div style="width: 30px; height: 30px; border-radius: 50%; background: ${goalCompleted ? '#9dcf9f' : 'transparent'}; border: 2px solid ${goalCompleted ? '#9dcf9f' : 'rgba(212,184,114,0.35)'}; display: flex; align-items: center; justify-content: center; font-size: 16px; color: #0b0d10;">${goalCompleted ? '✓' : ''}</div>
    </div>

    <div class="card" style="border-left: 3px solid #9fdca9;">
      <div style="font-size: 10px; color: #b7a889; text-transform: uppercase; margin-bottom: 4px; font-family: 'Inter', Arial, sans-serif;">Термин дня</div>
      <div style="font-size: 16px; color: #f5efe4; font-weight: 600; margin-bottom: 5px; font-family: 'Playfair Display', Georgia, serif;">${term.term}</div>
      <div style="font-size: 13px; color: #d6d1c5; line-height: 1.55;">${term.def}</div>
    </div>

    <div class="card" style="border-left: 3px solid #d4b872;">
      <div style="font-size: 10px; color: #b7a889; text-transform: uppercase; margin-bottom: 4px; font-family: 'Inter', Arial, sans-serif;">Совет дня</div>
      <div style="font-size: 13px; color: #d6d1c5; line-height: 1.55; font-style: italic;">«${tip}»</div>
    </div>

    <div class="card">
      <div style="font-size: 10px; color: #b7a889; text-transform: uppercase; margin-bottom: 10px; font-family: 'Inter', Arial, sans-serif; letter-spacing: 0.8px;">Навыки</div>
      <div class="skill-row"><div class="skill-name">Интеллект</div><div class="skill-bar-bg"><div class="skill-bar-fill" style="width: ${Math.min((skills.intellect/maxSkill)*100,100)}%"></div></div><div class="skill-value">${skills.intellect}</div></div>
      <div class="skill-row"><div class="skill-name">Дедукция</div><div class="skill-bar-bg"><div class="skill-bar-fill" style="width: ${Math.min((skills.deduction/maxSkill)*100,100)}%"></div></div><div class="skill-value">${skills.deduction}</div></div>
      <div class="skill-row"><div class="skill-name">Эмпатия</div><div class="skill-bar-bg"><div class="skill-bar-fill" style="width: ${Math.min((skills.empathy/maxSkill)*100,100)}%"></div></div><div class="skill-value">${skills.empathy}</div></div>
      <div class="skill-row"><div class="skill-name">Внимание</div><div class="skill-bar-bg"><div class="skill-bar-fill" style="width: ${Math.min((skills.attention/maxSkill)*100,100)}%"></div></div><div class="skill-value">${skills.attention}</div></div>
    </div>

    ${getMentorHtml()}
  `;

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
}

function renderCaseMenu() {
  const progressData = JSON.parse(localStorage.getItem('cabinet_progress') || '{}');

  let filteredCases = Object.keys(CASES).filter(id => {
    const c = CASES[id];
    if (c.level !== currentLevelFilter) return false;
    if (currentGenderFilter !== 'all' && c.gender !== currentGenderFilter) return false;
    const p = progressData[id] || 0;
    if (currentStatusFilter === 'done' && p < 100) return false;
    if (currentStatusFilter === 'todo' && p === 100) return false;
    return true;
  });

  const genderLabels = { all: 'ЛЮБОЙ', female: 'ЖЕНЩИНА', male: 'МУЖЧИНА' };
  const statusLabels = { all: 'ЛЮБОЕ', todo: 'В РАБОТЕ', done: 'РАСКРЫТО' };

  const tabsHtml = `
    <div style="display: flex; gap: 6px; margin-bottom: 10px;">
      <button class="action" style="flex:1; margin:0; padding: 10px 5px; font-size: 12px; text-align: center; ${currentLevelFilter === 'easy' ? 'background: rgba(143,201,154,0.22); border-color:#9dcf9f; color:#eaf5eb; font-weight:600;' : ''}" onclick="setLevel('easy')">Новичок</button>
      <button class="action" style="flex:1; margin:0; padding: 10px 5px; font-size: 12px; text-align: center; ${currentLevelFilter === 'medium' ? 'background: rgba(212,184,114,0.22); border-color:#d4b872; color:#f6ead0; font-weight:600;' : ''}" onclick="setLevel('medium')">Средний</button>
      <button class="action" style="flex:1; margin:0; padding: 10px 5px; font-size: 12px; text-align: center; ${currentLevelFilter === 'hard' ? 'background: rgba(192,57,43,0.22); border-color:#c85a4e; color:#f9dcd8; font-weight:600;' : ''}" onclick="setLevel('hard')">Сложный 🔒</button>
    </div>`;

  const filtersHtml = `
    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px;">
      <button class="filter-dropdown-btn" onclick="openFilterModal('gender')">
        <span>ПОЛ: ${genderLabels[currentGenderFilter] || 'ЛЮБОЙ'}</span><span class="arrow">▼</span>
      </button>
      <button class="filter-dropdown-btn" onclick="openFilterModal('status')">
        <span>СТАТУС: ${statusLabels[currentStatusFilter] || 'ЛЮБОЕ'}</span><span class="arrow">▼</span>
      </button>
    </div>
    <div style="text-align:center; font-size:11px; color:#b7a889; margin-bottom:10px; font-family:'Inter',Arial,sans-serif; letter-spacing:0.5px;">НАЙДЕНО ДЕЛ: <b style="color:#f5efe4;">${filteredCases.length}</b></div>
  `;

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

    let voiceBadge = '';
    if (id === TRIAL_CASE_ID && !hasSubscription) {
      voiceBadge = `<div style="position:absolute; top:8px; left:8px; background:rgba(212,184,114,0.95); color:#1b160b; padding:3px 7px; border-radius:5px; font-size:9px; font-weight:800; letter-spacing:0.3px; text-transform:uppercase; font-family:'Inter',Arial,sans-serif; box-shadow:0 2px 6px rgba(0,0,0,0.35); z-index:2;">🔊 Пробная озвучка</div>`;
    }

    const isBlocked = tutorialVisible && !tutorialCongratsCase && id !== 'opozdavshiy' && id !== TRIAL_CASE_ID;
    let lockBadge = '';
    if (isBlocked) {
      lockBadge = `<div style="position:absolute; top:8px; left:8px; background:rgba(0,0,0,0.75); color:#f0e0b0; padding:3px 7px; border-radius:5px; font-size:9px; font-weight:700; text-transform:uppercase; font-family:'Inter',Arial,sans-serif; box-shadow:0 2px 6px rgba(0,0,0,0.35); z-index:3;">🔒 Обучение</div>`;
    }

    return `<div id="case-card-${id}" class="${cardClass}" onclick="startCase('${id}')" style="cursor: pointer;">
      ${stampHtml}
      ${voiceBadge}
      ${lockBadge}
      <div class="case-card-img" style="background-image: url('assets/${c.image}'), url('${c.image}');"></div>
      <div class="case-card-content">
        <div class="case-card-title">${c.title}</div>
        <div class="case-card-info">Клиент: ${c.clientName}</div>
        <div class="case-progress-wrap">
          <div class="case-progress-text"><span>ПРОГРЕСС</span><span>${displayPercent}%</span></div>
          <div class="case-progress-bar"><div class="case-progress-fill" style="width: ${displayPercent}%;"></div></div>
        </div>
      </div>
    </div>`;
  }).join('');

  root.innerHTML = `${tabsHtml}${filtersHtml}<div>${casesHtml || '<div class="card" style="text-align:center;">По вашему фильтру дел нет</div>'}</div>${getMentorHtml()}`;
}

function renderStudy() { 
  const completedLectures = JSON.parse(localStorage.getItem('cabinet_completed_lectures') || '[]');
  const filteredLectures = Object.keys(LECTURES).filter(id => LECTURES[id].level === currentLectureFilter);
  const tabsHtml = `
    <div style="display: flex; gap: 6px; margin-bottom: 16px;">
      <button class="action" style="flex:1; margin:0; padding: 10px 5px; font-size: 12px; text-align: center; ${currentLectureFilter === 'base' ? 'background: rgba(143,201,154,0.22); border-color:#9dcf9f; color:#eaf5eb; font-weight:600;' : ''}" onclick="setLectureLevel('base')">Основы</button>
      <button class="action" style="flex:1; margin:0; padding: 10px 5px; font-size: 12px; text-align: center; ${currentLectureFilter === 'advanced' ? 'background: rgba(212,184,114,0.22); border-color:#d4b872; color:#f6ead0; font-weight:600;' : ''}" onclick="setLectureLevel('advanced')">Практика 🔒</button>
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
    return `<div class="${cardClass}" onclick="openLecture('${id}')" style="cursor: pointer;">${stampHtml}<div class="case-card-img" style="background-image: url('assets/${lec.image}'), url('${lec.image}');"></div><div class="case-card-content"><div class="case-card-title">${lec.title}</div><div class="case-card-info">Лекция</div></div></div>`;
  }).join('');
  
  const glossaryBtn = `
    <button class="action" onclick="openGlossary()" style="text-align:center; margin-top:0; margin-bottom:16px; background:rgba(212,184,114,0.14); border-color:#d4b872; color:#f0dfb8;">
      📖 Открыть глоссарий
    </button>`;
  
  root.innerHTML = `
    <div class="card">
      <h2 style="font-size:17px;color:#f3ede2;margin:0 0 12px 0;">Библиотека</h2>
      ${tabsHtml}
      ${glossaryBtn}
      <div>${lecturesHtml}</div>
    </div>
  `;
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
  let btnHtml = isDone ? `<div style="text-align:center; color:#9fdca9; font-size:14px; margin-top:20px;">Вы уже изучили эту лекцию ✓</div>` : `<button class="action btn-primary" onclick="completeLecture('${activeLectureId}')" style="margin-top:20px;">Завершить изучение</button>`;
  const highlightedContent = highlightTerms(lec.content);
  root.innerHTML = `<div class="card"><div style="width:100%; height:180px; background-image:url('assets/${lec.image}'), url('${lec.image}'); background-size:cover; background-position:center; border-radius:10px; margin-bottom:16px; border:1px solid rgba(212,184,114,.25);"></div><h2 style="font-size:19px; color:#f5efe4; margin:0 0 16px 0;">${lec.title}</h2><div class="lecture-content">${highlightedContent}</div>${btnHtml}</div>`;
}

function renderAchievements() {
  const unlocked = JSON.parse(localStorage.getItem('cabinet_achievements') || '[]');
  const metrics = getAchievementMetrics();
  const total = ACHIEVEMENTS.length;
  const unlockedCount = ACHIEVEMENTS.filter(a => (metrics[a.metric] || 0) >= (a.target || 1) || unlocked.includes(a.id)).length;
  const totalPercent = Math.round((unlockedCount / total) * 100);

  const html = ACHIEVEMENTS.map(a => {
    const target = a.target || 1;
    const current = Math.min(metrics[a.metric] || 0, target);
    const isUnlocked = current >= target || unlocked.includes(a.id);
    const percent = Math.round((Math.min(current, target) / target) * 100);

    return `
      <div class="ach-card ${isUnlocked ? 'ach-unlocked' : 'ach-locked'}">
        <div class="ach-top">
          <div class="ach-badge-icon">${a.icon}</div>
          <div class="ach-info">
            <div class="ach-title">${a.title}</div>
            <div class="ach-desc">${a.desc}</div>
          </div>
          ${isUnlocked ? `<div class="ach-done-pill">Получено</div>` : ''}
        </div>
        <div class="ach-progress-wrap">
          <div class="ach-progress-text">
            <span>ПРОГРЕСС</span>
            <span>${current} / ${target}</span>
          </div>
          <div class="ach-progress-bar">
            <div class="ach-progress-fill ${isUnlocked ? 'done' : ''}" style="width: ${percent}%;"></div>
          </div>
        </div>
      </div>
    `;
  }).join('');

  root.innerHTML = `
    <div class="card" style="border-left: 3px solid #d4b872;">
      <div style="font-size:10px; color:#b7a889; text-transform:uppercase; letter-spacing:0.7px; font-family:'Inter',Arial,sans-serif;">Коллекция наград</div>
      <div style="display:flex; align-items:center; justify-content:space-between; margin:5px 0 8px 0;">
        <div style="font-size:17px; color:#f5efe4; font-weight:600; font-family:'Playfair Display',Georgia,serif;">📁 Достижения</div>
        <div style="font-size:13px; color:#e2c78e; font-weight:700; font-family:'Inter',Arial,sans-serif;">${unlockedCount} / ${total}</div>
      </div>
      <div class="ach-progress-bar" style="height:7px;">
        <div class="ach-progress-fill done" style="width: ${totalPercent}%;"></div>
      </div>
    </div>
    <div class="ach-list">${html}</div>
  `;
}

function renderGlossary() {
  const html = Object.keys(GLOSSARY).map(term => `<div class="glossary-item"><div class="glossary-term">${term}</div><div class="glossary-def">${GLOSSARY[term]}</div></div>`).join('');
  root.innerHTML = `<div class="card"><h2 style="font-size:17px;color:#f3ede2;margin:0 0 12px;">Глоссарий</h2>${html}</div>`;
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
  const visits = JSON.parse(localStorage.getItem('cabinet_visits') || '[]'); const days = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']; const counters = JSON.parse(localStorage.getItem('cabinet_counters_by_date') || '{}');
  const completedCases = JSON.parse(localStorage.getItem('cabinet_completed_cases') || '[]');
  const allPerfect = Object.values(JSON.parse(localStorage.getItem('cabinet_progress') || '{}')).filter(p => p === 100).length;

  const daysHtml = days.map((day, i) => `<div class="chart-col"><div class="chart-square ${visits.includes(i) ? 'active' : ''}"></div><div class="chart-label">${day}</div></div>`).join('');
  const chartHtml = buildChartHtml(counters);
  const legendHtml = `<div class="chart-legend"><span><div class="legend-color cases"></div> Приёмы</span><span><div class="legend-color study"></div> Лекции</span></div>`;
  const achBtn = `<button class="action" onclick="openAchievements()" style="text-align:center; background:rgba(212,184,114,0.14); border-color:#d4b872; color:#f0dfb8;">🎯 Посмотреть достижения</button>`;

  root.innerHTML = `
    <div class="card" style="border-left: 3px solid #d4b872;">
      <div style="font-size:10px; color:#b7a889; text-transform:uppercase; letter-spacing:0.7px; font-family:'Inter',Arial,sans-serif;">Личное дело детектива</div>
      <div style="font-size:16px; color:#f5efe4; font-weight:600; margin:5px 0 0 0; font-family:'Playfair Display',Georgia,serif;">Раскрыто дел: ${completedCases.length} · Идеально: ${allPerfect}</div>
    </div>
    ${achBtn}
    <div class="card"><h2 style="font-size:15px;color:#f3ede2;margin:0;">Дни посещений</h2><div class="week-chart">${daysHtml}</div></div>
    <div class="card"><h2 style="font-size:15px;margin:0 0 10px;">Активность за неделю</h2><div class="bar-chart">${chartHtml}</div>${legendHtml}</div>
  `;
}

function renderSettings() {
  root.innerHTML = `
    <div class="card">
      <h2 style="font-size:17px;color:#f3ede2;margin:0 0 14px;">⚙️ Настройки</h2>

      <div class="settings-row">
        <div class="settings-label">
          <span>🎵 Громкость фоновой музыки</span>
          <span id="music-vol-val">${Math.round(bgMusicVolume * 100)}%</span>
        </div>
        <input type="range" class="volume-slider" min="0" max="0.3" step="0.01" value="${bgMusicVolume}" oninput="updateMusicVolumeFromSlider(this.value)">
      </div>

      <div class="settings-row">
        <div class="settings-label">
          <span>🔊 Громкость звуков и голоса</span>
          <span id="sfx-vol-val">${Math.round(sfxVolume * 100)}%</span>
        </div>
        <input type="range" class="volume-slider" min="0" max="1" step="0.05" value="${sfxVolume}" oninput="updateSfxVolumeFromSlider(this.value)">
      </div>

      <div class="settings-row" style="margin-bottom:0;">
        <div class="settings-label">
          <span>👨‍🏫 Обучение с наставником</span>
          <span>${tutorialVisible ? 'Вкл' : 'Выкл'}</span>
        </div>
        <button class="action" style="margin:0; text-align:center; padding:11px;" onclick="${tutorialVisible ? 'disableTutorial()' : 'enableTutorial()'}">
          ${tutorialVisible ? 'Отключить наставника' : 'Включить наставника'}
        </button>
      </div>
    </div>

    <div class="card" style="border-left: 3px solid #c85a4e; background: rgba(40,20,18,0.45);">
      <button class="action" style="text-align:center; background: transparent; color: #e0776c; border-color: rgba(192,57,43,0.55); margin:0;" onclick="resetAllProgress()">Сбросить весь прогресс</button>
    </div>
  `;
}

function getSphereIconSvg(sphereId) {
  switch(sphereId) {
    case 'emotions':
      return `<svg viewBox="0 0 24 24"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8z"/></svg>`;
    case 'behavior':
      return `<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-3-6.7"/><polyline points="21 3 21 9 15 9"/></svg>`;
    case 'relations':
      return `<svg viewBox="0 0 24 24"><circle cx="8" cy="12" r="5"/><circle cx="16" cy="12" r="5"/></svg>`;
    case 'defense':
      return `<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>`;
    case 'body':
      return `<svg viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`;
    case 'motives':
    default:
      return `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polygon points="16 8 14 14 8 16 10 10 16 8"/></svg>`;
  }
}

function renderDiagnosisGrid(caseId, isIntro = false) {
  const stats = getCaseDiagnosisStats(caseId);
  const activeCount = stats.filter(s => s.total > 0).length;
  return `
    <div class="diag-header">
      <div class="diag-header-title">Карта 6 сфер</div>
      <div class="diag-header-sub">${isIntro ? 'проявится в беседе' : `сфер с уликами: ${activeCount}`}</div>
    </div>
    <div class="diag-grid">
      ${stats.map(sp => {
        if (sp.total === 0) {
          return `<div class="diag-cell diag-empty">
            <div class="diag-icon">${getSphereIconSvg(sp.id)}</div>
            <div class="diag-title">${sp.title}</div>
            <div class="diag-val">—</div>
          </div>`;
        }
        const done = sp.found === sp.total;
        const cls = done ? 'diag-done' : (sp.found > 0 ? 'diag-partial' : 'diag-empty');
        const valText = isIntro ? '?' : (done ? `✓ ${sp.found}/${sp.total}` : `${sp.found}/${sp.total}`);
        return `<div class="diag-cell ${cls}">
          <div class="diag-icon">${getSphereIconSvg(sp.id)}</div>
          <div class="diag-title">${sp.title}</div>
          <div class="diag-val">${valText}</div>
        </div>`;
      }).join('')}
    </div>
  `;
}

function clientBrief() {
  const c = CASES[activeCaseId];
  const initials = c.clientName.split(' ').map(w => w[0]).join('').slice(0,2).toUpperCase();
  const levelRu = c.level === 'easy' ? 'Новичок' : (c.level === 'medium' ? 'Средний' : 'Сложный');
  return `
    <div class="client-brief">
      <div style="display:flex; align-items:center; gap:10px;">
        <div class="client-avatar">${initials}</div>
        <div style="flex-grow:1;">
          <div class="label">Клиент${c.gender === 'female' ? 'ка' : ''}</div>
          <div style="font-size:15.5px; color:#f5efe4; font-weight:600; font-family:'Playfair Display',Georgia,serif;">${c.clientName}</div>
        </div>
        <div class="client-level-badge">${levelRu}</div>
      </div>
      <div class="client">«${c.intro}»</div>
    </div>
  `;
}

function hudBarHtml(allowedTries) {
  const colorClass = state.trust > 50 ? '' : (state.trust > 25 ? 'low' : 'critical');
  return `
    <div class="hud-bar">
      <div class="hud-pill">⭐ ${state.score}</div>
      <div class="hud-pill" style="flex-grow:1; display:flex; align-items:center; gap:6px;">
        <span style="font-size:10px; color:#b7a889;">Доверие</span>
        <div class="trust-bar-bg" style="flex-grow:1;"><div class="trust-bar-fill ${colorClass}" style="width:${state.trust}%"></div></div>
        <span style="font-size:10px;">${state.trust}%</span>
      </div>
      <div class="hud-pill">🔍 ${state.clues.size}</div>
      ${typeof allowedTries === 'number' ? `<div class="hud-pill">Попытки: ${state.currentStepAsked}/${allowedTries}</div>` : ''}
    </div>
  `;
}

// ----------------------------------------------------------------------------
// Система подсказок наставника: единая функция возвращает { text, voiceKey, stepKey }
// ----------------------------------------------------------------------------
function getMentorHint() {
  if (tutorialCongratsCase) {
    const c = CASES[tutorialCongratsCase];
    return {
      text: `Поздравляю! Вы раскрыли дело «${c.title}» и прошли обучение. Теперь доступны все дела, лекции и разделы!`,
      voiceKey: `congrats_${tutorialCongratsCase}`,
      stepKey: `congrats_${tutorialCongratsCase}`
    };
  }

  if (view === 'home') {
    if (tutorialStage === 'study') {
      return {
        text: "Привет! Я твой наставник. Начнём с раздела «Изучаю» — там собраны лекции по психологии, типы любви и глоссарий. Пока идёт обучение, нажимай «Продолжить».",
        voiceKey: 'welcome_study',
        stepKey: 'home_study'
      };
    }
    return {
      text: "Отлично! Теперь раздел «Приём» — здесь ты выбираешь дело, знакомишься с клиентом и собираешь улики. Нажми «Продолжить», чтобы перейти к выбору дела.",
      voiceKey: 'welcome_case',
      stepKey: 'home_case'
    };
  }

  if (view === 'case' && !activeCaseId) {
    return {
      text: "Выбери первое дело — «Опаздывающий жених» в уровне «Новичок». Остальные дела откроются после обучения.",
      voiceKey: 'choose_case',
      stepKey: 'case_list'
    };
  }

  if (view === 'case' && activeCaseId) {
    if (!state) return null;

    // 1. Случайное событие
    if (state.pendingEvent) {
      const ev = state.pendingEvent;
      const bestIdx = ev.options.reduce((best, opt, i) => opt.effect > ev.options[best].effect ? i : best, 0);

      // При первом событии в деле — сначала обучающая реплика
      const firstEventKey = `first_event_${activeCaseId}`;
      if (!tutorialStepAcknowledged[firstEventKey]) {
        return {
          text: "Случайное событие — это проверка эмпатии. Правильная реакция повышает доверие, неправильная — снижает. Нажми на правильную реакцию ниже.",
          voiceKey: 'first_event',
          stepKey: firstEventKey
        };
      }

      return {
        text: `Случилось событие. Правильная реакция: «${ev.options[bestIdx].text}».`,
        voiceKey: `event_${ev.id}`,
        stepKey: `event_${activeCaseId}_${ev.id}`
      };
    }

    // 2. Первая улика
    const firstClueKey = `first_clue_${activeCaseId}`;
    if (state.clues.size === 1 && !tutorialStepAcknowledged[firstClueKey]) {
      return {
        text: "Отлично, первая улика! Улики — это ключевые фразы клиента, которые указывают на психологическую проблему. Они закрывают сферы в карте 6 сфер.",
        voiceKey: 'first_clue',
        stepKey: firstClueKey
      };
    }

    // 3. Первый пустой вопрос
    const firstEmptyKey = `first_empty_${activeCaseId}`;
    if (state.emptyAsked > 0 && !tutorialStepAcknowledged[firstEmptyKey]) {
      return {
        text: "Это пустой вопрос — он не даёт улику и не закрывает сферы. Лучше спрашивать про чувства и реакции клиента, а не про факты.",
        voiceKey: 'first_empty',
        stepKey: firstEmptyKey
      };
    }

    // 4. Несколько улик — про сферы
    const multiCluesKey = `multi_clues_${activeCaseId}`;
    if (state.clues.size >= 2 && !tutorialStepAcknowledged[multiCluesKey]) {
      return {
        text: "Улики бывают разные: одни указывают на эмоции, другие — на поведение, отношения или защиту. Смотри на карту 6 сфер — она подсказывает, каких сфер ещё не хватает.",
        voiceKey: 'multi_clues',
        stepKey: multiCluesKey
      };
    }

    // 5. Готов к версии
    if (state.readyForVersion) {
      return {
        text: "Улик собрано достаточно. Нажми «Продолжить» или кнопку «Перейти к выбору версии».",
        voiceKey: 'ready_version',
        stepKey: `ready_${activeCaseId}`
      };
    }

    // 6. Шаг 0 — интро
    if (state.step === 0) {
      return {
        text: "Клиент уже в кабинете. Нажми «Продолжить» или кнопку «Начать приём».",
        voiceKey: 'start_interview',
        stepKey: `intro_${activeCaseId}`
      };
    }

    // 7. Вопросы
    if (state.step === 1 || state.step === 2) {
      const step = CASES[activeCaseId].steps[state.step - 1];
      const available = step.questions.filter(q => !state.asked.has(q.id) && q.clue !== null);
      if (available.length > 0) {
        return {
          text: `Правильный вопрос: «${available[0].text}». Нажми на него или на «Продолжить».`,
          voiceKey: `question_${activeCaseId}_${available[0].id}`,
          stepKey: `question_${activeCaseId}_${state.step}_${available[0].id}`
        };
      }
      return {
        text: "Зацепок на этом шаге больше нет. Нажми «Продолжить».",
        voiceKey: 'no_more_clues',
        stepKey: `no_more_${activeCaseId}_${state.step}`
      };
    }

    // 8. Версия
    if (state.step === 3) {
      const correctV = CASES[activeCaseId].versions.find(v => v.id === CASES[activeCaseId].correctVersion);
      return {
        text: `Правильная версия: ${correctV.id} — «${correctV.text}». Нажми на неё или на «Продолжить».`,
        voiceKey: `correct_version_${activeCaseId}`,
        stepKey: `version_${activeCaseId}`
      };
    }

    // 9. Разбор
    if (state.step === 4) {
      return {
        text: "Изучи разбор и нажми «Продолжить» или «Завершить сеанс».",
        voiceKey: 'review',
        stepKey: `review_${activeCaseId}`
      };
    }
  }

  return null;
}

function handleMentorImgError(el) {
  if (el.dataset.tried === '1') {
    el.style.display = 'none';
    el.parentNode.innerHTML = '<span style="font-size:64px; line-height:1;">🕵️‍♀️</span>';
  } else {
    el.dataset.tried = '1';
    el.src = el.src.indexOf('assets/') > -1 ? 'mentor_shadow.png' : 'assets/mentor_shadow.png';
  }
}

function getMentorHtml() {
  if (!tutorialVisible) return '';
  if (state && state.failed) return '';

  const hint = getMentorHint();
  if (!hint) return '';
  if (tutorialStepAcknowledged[hint.stepKey]) return '';

  const isCongrats = !!tutorialCongratsCase;

  return `
    <div class="mentor-box" data-voice-key="${hint.voiceKey}">
      <div class="mentor-avatar">
        <img src="assets/mentor_shadow.png" alt="Наставник" class="mentor-figure" onerror="handleMentorImgError(this)">
      </div>
      <div class="mentor-content">
        <div class="mentor-bubble">${hint.text}</div>
        ${isCongrats
          ? `<div class="mentor-actions" style="grid-template-columns: 1fr;">
               <button class="mentor-btn ok" onclick="finishTutorialCongrats()">Продолжить</button>
             </div>`
          : `<div class="mentor-actions">
               <button class="mentor-btn skip" onclick="disableTutorial()">Отказаться от обучения</button>
               <button class="mentor-btn ok" onclick="acknowledgeTutorialStep()">Продолжить</button>
             </div>`
        }
      </div>
    </div>
  `;
}

function acknowledgeTutorialStep() {
  if (tutorialCongratsCase) {
    finishTutorialCongrats();
    return;
  }
  if (!tutorialVisible) return;

  // Главная
  if (view === 'home') {
    if (tutorialStage === 'study') {
      tutorialStage = 'case_btn';
      localStorage.setItem('cabinet_tutorial_stage', tutorialStage);
      playSound('click');
      render();
      return;
    }
    tutorialStage = 'case_list';
    localStorage.setItem('cabinet_tutorial_stage', tutorialStage);
    playSound('click');
    openCaseMenu();
    return;
  }

  // Список дел
  if (view === 'case' && !activeCaseId) {
    playSound('click');
    startCase('opozdavshiy');
    return;
  }

  // Внутри дела
  const hint = getMentorHint();
  if (!hint) return;

  // Информационные шаги — просто закрываем подсказку, состояние игры не меняем
  const infoSteps = ['first_clue', 'first_empty', 'multi_clues', 'first_event'];
  if (infoSteps.some(s => hint.stepKey.startsWith(s))) {
    tutorialStepAcknowledged[hint.stepKey] = true;
    playSound('click');
    render();
    return;
  }

  // Действующие шаги — выполняем соответствующее действие
  if (state && view === 'case' && activeCaseId) {
    if (state.pendingEvent) {
      const ev = state.pendingEvent;
      const bestIdx = ev.options.reduce((best, opt, i) => opt.effect > ev.options[best].effect ? i : best, 0);
      tutorialStepAcknowledged[hint.stepKey] = true;
      resolveEvent(bestIdx);
      return;
    }
    if (state.readyForVersion) {
      tutorialStepAcknowledged[hint.stepKey] = true;
      goToVersion();
      return;
    }
    if (state.step === 0) {
      tutorialStepAcknowledged[hint.stepKey] = true;
      startInterview();
      return;
    }
    if (state.step === 1 || state.step === 2) {
      const step = CASES[activeCaseId].steps[state.step - 1];
      const available = step.questions.filter(q => !state.asked.has(q.id) && q.clue !== null);
      if (available.length > 0) {
        tutorialStepAcknowledged[hint.stepKey] = true;
        ask(available[0].id);
      }
      return;
    }
    if (state.step === 3) {
      tutorialStepAcknowledged[hint.stepKey] = true;
      chooseVersion(CASES[activeCaseId].correctVersion);
      return;
    }
    if (state.step === 4) {
      tutorialStepAcknowledged[hint.stepKey] = true;
      finishCase();
      return;
    }
  }
}

function applyTutorialHighlight() {
  document.querySelectorAll('.tutorial-pulse').forEach(el => el.classList.remove('tutorial-pulse'));
  if (!tutorialVisible) return;
  if (state && state.failed) return;
  if (tutorialCongratsCase) return;

  const hint = getMentorHint();
  if (!hint) return;
  if (tutorialStepAcknowledged[hint.stepKey]) return;

  // Информационные шаги — не подсвечиваем ничего (пользователь читает текст)
  const infoSteps = ['first_clue', 'first_empty', 'multi_clues', 'first_event'];
  if (infoSteps.some(s => hint.stepKey.startsWith(s))) return;

  let target = null;
  const vkey = hint.voiceKey || '';

  if (vkey === 'welcome_study') {
    target = document.getElementById('btn-menu-study');
  } else if (vkey === 'welcome_case') {
    target = document.getElementById('btn-menu-case');
  } else if (vkey === 'choose_case') {
    target = document.getElementById('case-card-opozdavshiy') || document.querySelector('.case-card');
  } else if (vkey === 'start_interview') {
    target = document.getElementById('btn-start-interview');
  } else if (vkey === 'ready_version') {
    target = document.getElementById('btn-go-version');
  } else if (vkey === 'no_more_clues') {
    target = null;
  } else if (vkey === 'review') {
    target = document.getElementById('btn-finish-case');
  } else if (vkey.startsWith('event_')) {
    const ev = state && state.pendingEvent;
    if (ev) {
      const bestIdx = ev.options.reduce((best, opt, i) => opt.effect > ev.options[best].effect ? i : best, 0);
      const btns = document.querySelectorAll('.e-btn');
      target = btns[bestIdx] || btns[0];
    }
  } else if (vkey.startsWith('question_')) {
    const parts = vkey.split('_');
    const qid = parts.slice(2).join('_');
    target = document.querySelector(`.q-btn[data-qid="${qid}"]`) || document.querySelector('.q-btn');
  } else if (vkey.startsWith('correct_version_')) {
    const correctId = CASES[activeCaseId].correctVersion;
    target = document.querySelector(`.v-btn[data-vid="${correctId}"]`) || document.querySelector('.v-btn');
  }

  if (target) target.classList.add('tutorial-pulse');
}

function renderCase() {
  if (state.failed) return renderFail();
  if (state.pendingEvent) return renderEvent();
  if (state.step === 0) return renderIntro();
  if (state.step === 1 || state.step === 2) return renderQuestion(state.step);
  if (state.readyForVersion) return renderQuestion(state.step);
  if (state.step === 3) return renderVersion();
  if (state.step === 4) return renderReview();
}

function renderIntro() { 
  root.innerHTML = `
    ${clientBrief()}
    ${renderDiagnosisGrid(activeCaseId, true)}
    <button id="btn-start-interview" class="action btn-primary" onclick="startInterview()">Начать приём</button>
    ${getMentorHtml()}
  `; 
}

function renderQuestion(stepNum) {
  if (state.readyForVersion) {
    root.innerHTML = `
      ${clientBrief()}
      ${hudBarHtml()}
      ${renderDiagnosisGrid(activeCaseId)}
      <div class="card" style="text-align: center; border-color: rgba(212,184,114,0.45); background: linear-gradient(160deg, rgba(44,38,24,0.85), rgba(26,24,18,0.92)); margin-top: 10px;">
        <div style="font-size: 36px; margin-bottom: 4px;">🔍</div>
        <h3 style="color: #e2c78e; margin: 0 0 6px 0; font-family:'Playfair Display',Georgia,serif;">Улик достаточно!</h3>
        <p style="color: #d6d1c5; font-size: 13px; line-height: 1.5; margin-bottom: 12px;">Вы выслушали клиента и собрали доступные зацепки. Теперь пришло время выдвинуть вашу версию.</p>
        <button id="btn-go-version" class="action btn-primary" onclick="goToVersion()">Перейти к выбору версии</button>
      </div>
      ${getMentorHtml()}
    `;
    return;
  }

  const step = CASES[activeCaseId].steps[stepNum - 1];
  let allowedTries = step.questions.filter(q => q.clue !== null).length;
  if (allowedTries === 0) allowedTries = 1; 
  const availableQuestions = step.questions.filter(q => !state.asked.has(q.id));

  const historyHtml = state.history.map((h, i) => {
    let voiceHtml = '';
    if (i === state.history.length - 1 && !canVoice(activeCaseId)) {
      voiceHtml = `<button class="voice-lock" onclick="startCase('${TRIAL_CASE_ID}')">🔊 Озвучка — в подписке. Попробовать в «Любовь-маньяк»</button>`;
    }
    return `
    <div class="card" style="margin-bottom: 8px; background: rgba(18,24,20,0.72); border-left: 2px solid rgba(212,184,114,0.4);">
      <div style="font-size: 11px; color: #9aa79b; margin-bottom: 4px; font-family:'Inter',Arial,sans-serif;">Вы спросили: ${h.q}</div>
      <div class="client" onclick="speak('${h.a.replace(/'/g, "\\'")}', '${CASES[activeCaseId].gender}')" style="cursor: pointer; color:#f0ece2; font-size:14px; line-height:1.5;">${h.a}</div>
      ${h.clue ? `<div class="meta" style="margin-top: 7px; font-size: 12px; color: #9fdca9; font-weight: 600; font-family:'Inter',Arial,sans-serif;">✦ Зацепка: ${CLUE_LABELS[h.clue] || h.clue}</div>` : `<div class="meta" style="margin-top: 7px; font-size: 11px; color: #8a968b; font-family:'Inter',Arial,sans-serif;">Пустой вопрос — зацепки нет</div>`}
      ${voiceHtml}
    </div>
  `}).join('');

  const buttons = availableQuestions.map(q => `<button class="action q-btn" data-qid="${q.id}" onclick="ask('${q.id}', this)">${q.text}</button>`).join('');
  
  root.innerHTML = `
    ${clientBrief()}
    ${hudBarHtml(allowedTries)}
    ${renderDiagnosisGrid(activeCaseId)}
    <div style="display:flex; justify-content:space-between; align-items:center; margin:4px 2px 6px 2px; gap:8px;">
      <div style="font-size:12.5px; color:#e2d8c3; font-family:'Playfair Display',Georgia,serif; font-weight:600;">${step.prompt}</div>
      <button class="action" style="width:auto; margin:0; padding:6px 10px; font-size:11px; background:rgba(212,184,114,0.12); border-color:rgba(212,184,114,0.4); color:#e6cf98; white-space:nowrap;" onclick="useSupervision()">🔎 Супервизия (−2)</button>
    </div>
    ${historyHtml}
    <div class="card" style="margin-top: 10px; border-top: 2px solid rgba(212,184,114,0.22);">
      ${buttons || '<div style="color:#a8b5a5; font-size:13px;">Вопросы на этом шаге закончились...</div>'}
    </div>
    ${getMentorHtml()}
  `;
}

function renderEvent() {
  const ev = state.pendingEvent;
  const gender = CASES[activeCaseId].gender;
  const clientWord = gender === 'female' ? 'Клиентка' : 'Клиент';
  let evText = ev.text.replace(/Клиент/g, clientWord);
  
  const optionsHtml = ev.options.map((opt, index) => `<button class="action e-btn" data-eidx="${index}" onclick="resolveEvent(${index})">${opt.text}</button>`).join('');
  root.innerHTML = `
    ${clientBrief()}
    ${hudBarHtml()}
    <div class="card" style="border-left: 3px solid #d4b872; background: linear-gradient(160deg, rgba(40,34,22,0.95), rgba(24,22,18,0.98));">
      <div style="font-size: 10px; color: #d4b872; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 8px; font-family:'Inter',Arial,sans-serif;">Случайное событие</div>
      <div class="client" style="margin-bottom: 14px; color:#f0ece2; font-size:14px; line-height:1.5;">${evText}</div>
      ${optionsHtml}
    </div>
    ${getMentorHtml()}
  `;
}

function renderFail() {
  root.innerHTML = `
    ${clientBrief()}
    <div class="card" style="border-color: rgba(192,57,43,0.6); background: rgba(40,18,16,0.55); text-align: center;">
      <h2 style="color: #e0776c; font-size: 19px; margin-top:0;">Приём прерван</h2>
      <p class="client" style="border-top:none; padding-top:0;">Клиент потерял доверие и ушёл. Вы не смогли установить контакт.</p>
      <button class="action" onclick="openCaseMenu()" style="margin-top: 14px; text-align: center; background: transparent; border-color: #c85a4e; color: #e0776c;">Вернуться к делам</button>
    </div>
  `;
}

function renderVersion() { 
  const buttons = CASES[activeCaseId].versions.map(v => `<button class="action v-btn" data-vid="${v.id}" onclick="chooseVersion('${v.id}')">${v.text}</button>`).join(''); 
  root.innerHTML = `
    ${clientBrief()}
    ${hudBarHtml()}
    ${renderDiagnosisGrid(activeCaseId)}
    <div class="card">
      <div class="client" style="font-weight:600; margin:0 0 6px 0; border-top:none; padding-top:0; color:#e2c78e; font-family:'Playfair Display',Georgia,serif; font-size:16px;">Ваша версия?</div>
      ${buttons}
    </div>
    ${getMentorHtml()}
  `; 
}

function renderReview() {
  const isCorrect = state.version === CASES[activeCaseId].correctVersion;
  const text = isCorrect ? CASES[activeCaseId].reviewCorrect : CASES[activeCaseId].reviewWrong;
  const foundLabels = [...state.clues].map(cl => CLUE_LABELS[cl] || cl);

  let promoHtml = '';
  if (activeCaseId === TRIAL_CASE_ID && !hasSubscription) {
    promoHtml = `
      <div class="card" style="border-left: 3px solid #d4b872; background: rgba(40,30,10,0.5); margin-top: 10px;">
        <div style="font-size: 13px; color: #ede8dd; text-align: center; margin-bottom: 8px;">Понравилось, как клиент говорит голосом?</div>
        <button class="action btn-primary" onclick="localStorage.setItem('sub_active', '1'); location.reload();">⭐ Оформить подписку</button>
      </div>
    `;
  }

  root.innerHTML = `
    ${clientBrief()}
    <div class="card" style="border-left: 3px solid ${isCorrect ? '#8fc99a' : '#c85a4e'};">
      <h2 style="margin-top:0;">${isCorrect ? 'Верный след' : 'Разбор супервизора'}</h2>
      <p style="color:#e2ddd1; line-height:1.6; font-size:13.5px;">${text}</p>
      <div style="font-size: 12px; color: #b7a889; margin-top: 14px; padding-top: 12px; border-top: 1px solid rgba(212,184,114,.18); text-align: center; font-family:'Inter',Arial,sans-serif;">
        Очки: <b style="color: #f5efe4;">${state.score}</b> · Зацепок: <b style="color: #f5efe4;">${state.clues.size}</b> · Доверие: <b style="color: #f5efe4;">${state.trust}%</b>
      </div>
    </div>
    <div class="card">
      <div style="font-size:10px; color:#d4b872; text-transform:uppercase; letter-spacing:0.8px; margin-bottom:8px; font-family:'Inter',Arial,sans-serif;">Досье улик (6 сфер)</div>
      ${renderDiagnosisGrid(activeCaseId)}
      <div style="margin-top:10px; font-size:12.5px; color:#d8d3c7; line-height:1.65;">
        <b style="color:#e2c78e;">Найденные красные флаги:</b><br>
        ${foundLabels.length ? foundLabels.map(l => `✦ ${l}`).join('<br>') : 'Зацепки не собраны.'}
      </div>
    </div>
    ${promoHtml}
    <div class="card" style="border-left: 3px solid #c85a4e; background: rgba(40,20,20,0.5);">
      <div style="font-size: 12px; color: #e8e2d6; text-align: center;">Если вам нужна реальная поддержка — она существует.</div>
      <button class="action" style="text-align: center; background: transparent; border-color: #c85a4e; color: #e0776c; margin-top: 8px;" onclick="alert('Телефон доверия: 8-800-2000-122 (бесплатно, анонимно)')">📞 Мне нужна реальная помощь</button>
    </div>
    <button id="btn-finish-case" class="action btn-primary" onclick="finishCase()">Завершить сеанс</button>
    ${getMentorHtml()}
  `;
}

// ============================================================================
// БЛОК 9: ЗАПУСК ПРИЛОЖЕНИЯ И МОДАЛКА ПРАВИЛ
// ============================================================================
trackVisit(); 
resetCase(); 
render();

function showRulesModal() {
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
          <li>Ищите «зацепки» — они закрывают 6 сфер диагностики.</li>
          <li>Следите за шкалой доверия.</li>
          <li>В конце выберите верную версию.</li>
        </ul>
      </div>
      <p style="font-size: 13px; color: #d4b872; font-style: italic; text-align: center;">
        🎧 Совет: на iPhone включите звук, чтобы услышать голоса клиентов.
      </p>
      <button class="action" style="margin-top: 10px; background: #5a6a5e; text-align: center;" onclick="closeRulesModalAndStart()">Понятно, начать!</button>
    </div>
  `;
  document.body.appendChild(overlay);
}

function closeRulesModalAndStart() {
  const modal = document.getElementById('rules-modal');
  if (modal) modal.remove();
  if (!onboardingDone) {
    onboardingStep = 1;
    localStorage.setItem('cabinet_onboarding_step', '1');
    view = 'home';
    activeCaseId = null;
    render();
  } else {
    render();
  }
}

setTimeout(showRulesModal, 1500);
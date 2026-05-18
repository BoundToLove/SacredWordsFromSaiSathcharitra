let quotesData = [];
let currentUtterance = null;
let currentAudioBtn = null;
let activeChapter = null;
let bgMusic = null;
let musicPlaying = false;

async function init() {
  const response = await fetch('/api/quotes');
  quotesData = await response.json();
  renderChapterList();
  setupMobile();
  setupVoices();
  setupMusic();
  setupEnterButton();
  handleDeepLink();
  window.addEventListener('hashchange', handleDeepLink);
}

function handleDeepLink() {
  const hash = window.location.hash.replace('#', '');
  if (!hash) return;

  let chapterNum, quoteId;

  const flatMatch = hash.match(/^q(\d+)$/i);
  if (flatMatch) {
    const flatIndex = parseInt(flatMatch[1]) - 1;
    let count = 0;
    for (const ch of quotesData) {
      for (const q of ch.quotes) {
        if (count === flatIndex) {
          chapterNum = ch.chapter;
          quoteId = q.id;
          break;
        }
        count++;
      }
      if (quoteId) break;
    }
  } else if (hash.includes('-')) {
    const [chapterStr, quoteStr] = hash.split('-');
    chapterNum = parseInt(chapterStr);
    if (quoteStr) quoteId = `${chapterNum}-${quoteStr}`;
  } else {
    chapterNum = parseInt(hash);
  }

  if (!chapterNum) return;
  const chapter = quotesData.find(ch => ch.chapter === chapterNum);
  if (!chapter) return;

  startMusic();
  selectChapter(chapterNum);

  if (quoteId) {
    setTimeout(() => {
      const card = document.querySelector(`[data-quote-id="${quoteId}"]`);
      if (card) {
        const quoteCard = card.closest('.quote-card');
        if (quoteCard) {
          quoteCard.classList.add('highlighted');
          quoteCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setTimeout(() => quoteCard.classList.remove('highlighted'), 3000);
        }
      }
    }, 300);
  }
}

function copyQuoteLink(quoteId) {
  const url = `${window.location.origin}${window.location.pathname}#${quoteId}`;
  navigator.clipboard.writeText(url).then(() => {
    const btn = document.querySelector(`.btn-link[data-quote-id="${quoteId}"]`);
    if (btn) {
      const originalText = btn.innerHTML;
      btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg> Copied!`;
      setTimeout(() => { btn.innerHTML = originalText; }, 2000);
    }
  });
}

function renderChapterList() {
  const list = document.getElementById('chapterList');
  const fragment = document.createDocumentFragment();

  quotesData.forEach(ch => {
    const div = document.createElement('div');
    div.className = 'chapter-item';
    div.dataset.chapter = ch.chapter;
    div.innerHTML = `
      <div class="chapter-number">Chapter ${ch.chapter}</div>
      <div class="chapter-title">${ch.chapterTitle}</div>
    `;
    div.addEventListener('click', () => selectChapter(ch.chapter));
    fragment.appendChild(div);
  });

  list.appendChild(fragment);
}

let playAllActive = false;
let playAllQueue = [];
let playAllIndex = 0;

function setupEnterButton() {
  const btn = document.getElementById('enterBtn');
  if (btn) {
    btn.addEventListener('click', () => {
      startMusic();
      selectChapter(quotesData[0].chapter);
    });
  }

  const playAllBtn = document.getElementById('playAllBtn');
  if (playAllBtn) {
    playAllBtn.addEventListener('click', () => {
      if (playAllActive) {
        stopPlayAll();
      } else {
        startPlayAll();
      }
    });
  }
}

function startPlayAll() {
  playAllActive = true;
  playAllQueue = [];
  playAllIndex = 0;

  quotesData.forEach(ch => {
    ch.quotes.forEach(q => {
      playAllQueue.push({ chapter: ch.chapter, quote: q });
    });
  });

  const btn = document.getElementById('playAllBtn');
  btn.classList.add('playing');
  btn.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="6" y="4" width="4" height="16" rx="1"></rect>
      <rect x="14" y="4" width="4" height="16" rx="1"></rect>
    </svg>
    Stop Playing
  `;

  startMusic();
  playNextInQueue();
}

function stopPlayAll() {
  playAllActive = false;
  playAllQueue = [];
  playAllIndex = 0;
  stopAudio();

  const btn = document.getElementById('playAllBtn');
  if (btn) {
    btn.classList.remove('playing');
    btn.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polygon points="5 3 19 12 5 21 5 3"></polygon>
        <line x1="19" y1="3" x2="19" y2="21" stroke-width="2.5"></line>
      </svg>
      Play All Quotes
    `;
  }
}

function playNextInQueue() {
  if (!playAllActive || playAllIndex >= playAllQueue.length) {
    stopPlayAll();
    return;
  }

  const item = playAllQueue[playAllIndex];

  if (activeChapter !== item.chapter) {
    selectChapter(item.chapter);
  }

  setTimeout(() => {
    const card = document.querySelector(`[data-quote-id="${item.quote.id}"]`);
    if (card) {
      const quoteCard = card.closest('.quote-card');
      if (quoteCard) {
        quoteCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
        quoteCard.classList.add('highlighted');
        setTimeout(() => quoteCard.classList.remove('highlighted'), 3000);
      }
    }

    if (musicPlaying) fadeMusic(0.005, 600);

    const fullEmotion = detectEmotion(item.quote.quote);
    const units = splitIntoSpeechUnits(item.quote.quote);
    let unitIndex = 0;

    function speakNextUnit() {
      if (!playAllActive) return;
      if (unitIndex >= units.length) {
        playAllIndex++;
        if (musicPlaying) fadeMusic(0.010, 800);
        setTimeout(playNextInQueue, 1200);
        return;
      }

      const unit = units[unitIndex];
      if (!unit.text) { unitIndex++; speakNextUnit(); return; }

      const sentenceEmotion = detectEmotion(unit.text);
      const emotion = sentenceEmotion.intensity > 0.5 ? sentenceEmotion : fullEmotion;
      const params = getEmotionParams(emotion.emotion, emotion.intensity, unit.text.length);

      const utterance = new SpeechSynthesisUtterance(unit.text);
      const voice = getPreferredVoice();
      if (voice) utterance.voice = voice;

      utterance.rate = params.rate;
      utterance.pitch = params.pitch;
      utterance.volume = params.volume || 1;

      const pause = unit.isClause ? Math.max(params.pause * 0.5, 350) : params.pause;

      utterance.onend = () => {
        unitIndex++;
        setTimeout(speakNextUnit, pause);
      };

      utterance.onerror = () => {
        playAllIndex++;
        setTimeout(playNextInQueue, 500);
      };

      speechSynthesis.speak(utterance);
    }

    speakNextUnit();
  }, 500);
}

function selectChapter(chapterNum) {
  if (activeChapter === chapterNum) return;
  activeChapter = chapterNum;
  stopAudio();

  document.querySelectorAll('.chapter-item').forEach(el => {
    el.classList.toggle('active', parseInt(el.dataset.chapter) === chapterNum);
  });

  const chapter = quotesData.find(ch => ch.chapter === chapterNum);
  if (!chapter) return;

  const welcome = document.getElementById('welcomeScreen');
  const container = document.getElementById('quotesContainer');

  welcome.style.display = 'none';
  container.classList.remove('visible');
  void container.offsetWidth;

  document.getElementById('chapterHeader').innerHTML = `
    <div class="chapter-label">Chapter ${chapter.chapter}</div>
    <h2>${chapter.chapterTitle}</h2>
  `;

  const quotesList = document.getElementById('quotesList');
  quotesList.innerHTML = chapter.quotes.map(q => `
    <div class="quote-card">
      <div class="quote-addressed">${formatAddressed(q.addressedTo)}</div>
      <div class="quote-text">${q.quote}</div>
      <div class="quote-actions">
        <button class="btn btn-audio" data-quote-id="${q.id}" aria-label="Listen to quote">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
            <path class="audio-icon-waves" d="M15.54 8.46a5 5 0 0 1 0 7.08"></path>
            <path class="audio-icon-waves" d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
          </svg>
          Listen
        </button>
        <button class="btn btn-expand" data-quote-id="${q.id}" aria-label="Show full context">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M6 9l6 6 6-6"></path>
          </svg>
          Full Context
        </button>
        <button class="btn btn-chapter" data-chapter="${chapter.chapter}" aria-label="Read full chapter">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
          </svg>
          Full Chapter
        </button>
        <button class="btn btn-link" data-quote-id="${q.id}" aria-label="Copy link to quote">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
          </svg>
          Share
        </button>
      </div>
      <div class="context-panel" id="context-${q.id}">
        <h4>Full Leela from Sri Sai Satcharitra</h4>
        <p>${q.context}</p>
      </div>
    </div>
  `).join('');

  quotesList.querySelectorAll('.btn-audio').forEach(btn => {
    btn.addEventListener('click', () => toggleAudio(btn.dataset.quoteId, btn));
  });

  quotesList.querySelectorAll('.btn-expand').forEach(btn => {
    btn.addEventListener('click', () => toggleContext(btn.dataset.quoteId));
  });

  quotesList.querySelectorAll('.btn-chapter').forEach(btn => {
    btn.addEventListener('click', () => openFullChapter(parseInt(btn.dataset.chapter)));
  });

  quotesList.querySelectorAll('.btn-link').forEach(btn => {
    btn.addEventListener('click', () => copyQuoteLink(btn.dataset.quoteId));
  });

  container.classList.add('visible');
  document.getElementById('content').scrollTo({ top: 0, behavior: 'instant' });

  if (window.innerWidth <= 768) closeMobile();
}

function formatAddressed(addressedTo) {
  if (!addressedTo) return 'Sri Sai Baba said';
  const cleaned = addressedTo.replace(/^to\s+/i, '');
  return `Sri Sai Baba said this ${addressedTo.toLowerCase().startsWith('to') ? addressedTo : 'to ' + cleaned}`;
}

function toggleContext(quoteId) {
  document.getElementById(`context-${quoteId}`).classList.toggle('visible');
}

/* ============ FULL CHAPTER OVERLAY ============ */
async function openFullChapter(chapterNum) {
  const chapter = quotesData.find(ch => ch.chapter === chapterNum);
  if (!chapter) return;

  let overlay = document.getElementById('chapterOverlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'chapterOverlay';
    overlay.className = 'chapter-overlay';
    document.body.appendChild(overlay);
  }

  overlay.innerHTML = `
    <div class="chapter-overlay-content">
      <div class="chapter-overlay-header">
        <div>
          <div class="chapter-label">Chapter ${chapter.chapter}</div>
          <h2>${chapter.chapterTitle}</h2>
        </div>
        <button class="btn chapter-overlay-close" aria-label="Close">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
          Close
        </button>
      </div>
      <div class="chapter-overlay-body">
        <p class="chapter-loading">Loading full chapter...</p>
      </div>
    </div>
  `;

  overlay.classList.add('visible');
  document.body.style.overflow = 'hidden';

  overlay.querySelector('.chapter-overlay-close').addEventListener('click', closeFullChapter);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeFullChapter();
  });

  try {
    const res = await fetch(`/api/chapter/${chapterNum}`);
    const data = await res.json();
    const body = overlay.querySelector('.chapter-overlay-body');
    const paragraphs = data.text.split(/\n\s*\n/).filter(p => p.trim());
    body.innerHTML = paragraphs.map(p => `<p>${p.trim()}</p>`).join('');
  } catch {
    overlay.querySelector('.chapter-overlay-body').innerHTML = '<p>Could not load chapter text.</p>';
  }
}

function closeFullChapter() {
  const overlay = document.getElementById('chapterOverlay');
  if (overlay) {
    overlay.classList.remove('visible');
    document.body.style.overflow = '';
  }
}

/* ============ BACKGROUND MUSIC ============ */
function setupMusic() {
  bgMusic = document.getElementById('bgMusic');
  bgMusic.volume = 0.010;

  const control = document.getElementById('musicControl');
  control.addEventListener('click', () => {
    if (musicPlaying) stopMusic();
    else startMusic();
  });

  // Browsers block autoplay until user interacts — start music on first click anywhere
  function startOnFirstInteraction() {
    startMusic();
    document.removeEventListener('click', startOnFirstInteraction);
    document.removeEventListener('touchstart', startOnFirstInteraction);
  }
  document.addEventListener('click', startOnFirstInteraction);
  document.addEventListener('touchstart', startOnFirstInteraction);
}

function startMusic() {
  if (!bgMusic || musicPlaying) return;
  bgMusic.play().then(() => {
    musicPlaying = true;
    document.getElementById('musicControl').classList.add('playing');
    document.querySelector('.music-icon').style.display = '';
    document.querySelector('.music-muted-icon').style.display = 'none';
  }).catch(() => {});
}

function stopMusic() {
  if (!bgMusic) return;
  bgMusic.pause();
  musicPlaying = false;
  document.getElementById('musicControl').classList.remove('playing');
  document.querySelector('.music-icon').style.display = 'none';
  document.querySelector('.music-muted-icon').style.display = '';
}

/* ============ TEXT-TO-SPEECH WITH EMOTIONAL MODULATION ============ */
let voices = [];

function setupVoices() {
  const load = () => { voices = speechSynthesis.getVoices(); };
  load();
  if (speechSynthesis.onvoiceschanged !== undefined) {
    speechSynthesis.onvoiceschanged = load;
  }
}

function getPreferredVoice() {
  const indianVoice = voices.find(v => v.lang === 'en-IN' && /male|rishi|kumar|raj/i.test(v.name))
    || voices.find(v => v.lang === 'en-IN')
    || voices.find(v => v.name.includes('Rishi'));

  if (indianVoice) return indianVoice;

  const preferred = [
    'Google हिन्दी', 'Lekha',
    'Daniel', 'Aaron',
    'Google UK English Male'
  ];
  for (const name of preferred) {
    const v = voices.find(v => v.name.includes(name));
    if (v) return v;
  }
  return voices.find(v => v.lang.startsWith('en'))
    || null;
}

function detectEmotion(text) {
  const lower = text.toLowerCase();

  const angryWords = /\bwhy do you\b|mad|looting|charges me|blames me|kill|rascal|kick out|fool|scold|fury|wrath|vile|get away|get down|stop|cruel|hue and cry|turbulent|quarrel/i;
  const gentleWords = /\bblessed\b|bliss|love|mercy|merciful|peace|happiness|faith|patience|devotion|protect|grace|gentle|kind|comfort|tender|sweet|nectar|welfare|care/i;
  const commandWords = /\bgo\b|bring|take|give|come|stop|stay|do not|remember|listen|hear|read|meditate|surrender|worship/i;
  const questionWords = /\?/;
  const teachingWords = /\bknow\b|understand|realize|truth|brahma|self|soul|spirit|guru|god|lord|maya|karma|mind|ego|attachment|liberation|salvation|realization/i;
  const sadWords = /\bsuffer|pain|sorrow|death|die|calamity|affliction|trouble|misfortune|wail|cry|weep/i;
  const reassuringWords = /\bdo not be afraid\b|fear not|be calm|don't worry|don't be anxious|cast off|care-free|carefree|will protect|will cure|will give|allah accha|god will/i;

  let emotion = 'serene';
  let intensity = 0.5;

  if (angryWords.test(lower)) {
    emotion = 'stern';
    intensity = 0.8;
  }
  if (reassuringWords.test(lower)) {
    emotion = 'reassuring';
    intensity = 0.7;
  }
  if (gentleWords.test(lower) && !angryWords.test(lower)) {
    emotion = 'gentle';
    intensity = 0.6;
  }
  if (teachingWords.test(lower) && !angryWords.test(lower)) {
    emotion = 'teaching';
    intensity = 0.5;
  }
  if (sadWords.test(lower) && !angryWords.test(lower)) {
    emotion = 'compassionate';
    intensity = 0.6;
  }
  if (questionWords.test(text)) {
    if (angryWords.test(lower)) {
      emotion = 'stern';
      intensity = 0.85;
    } else {
      emotion = 'questioning';
      intensity = 0.5;
    }
  }

  return { emotion, intensity };
}

function getEmotionParams(emotion, intensity, sentenceLen) {
  const isLong = sentenceLen > 100;
  const isMedium = sentenceLen > 50;

  const params = {
    serene:       { rate: 0.72, pitch: 0.95, volume: 0.9, pause: 700 },
    gentle:       { rate: 0.65, pitch: 1.0, volume: 0.8, pause: 850 },
    stern:        { rate: 0.95, pitch: 0.7, volume: 1.0, pause: 400 },
    teaching:     { rate: 0.68, pitch: 0.95, volume: 0.9, pause: 750 },
    reassuring:   { rate: 0.6, pitch: 1.05, volume: 0.85, pause: 900 },
    compassionate:{ rate: 0.58, pitch: 1.0, volume: 0.8, pause: 950 },
    questioning:  { rate: 0.78, pitch: 1.15, volume: 0.95, pause: 550 },
  };

  const p = { ...(params[emotion] || params.serene) };

  const intensityMod = (intensity - 0.5) * 0.3;
  p.rate += (emotion === 'stern' ? intensityMod : -intensityMod) * 0.1;
  p.pitch += (emotion === 'stern' ? -intensityMod : intensityMod) * 0.1;

  if (isLong) {
    p.rate -= 0.06;
    p.pause += 250;
  } else if (!isMedium) {
    p.rate += 0.03;
    p.pause -= 100;
  }

  return p;
}

function splitIntoSpeechUnits(text) {
  const units = [];
  const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [text];

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;

    if (trimmed.length > 80) {
      const clauses = trimmed.split(/(?:,\s*|\s*;\s*|\s*—\s*|\s*-\s+|\s*\.\.\.\s*)/);
      let current = '';
      for (const clause of clauses) {
        if (!clause.trim()) continue;
        if (current && (current + clause).length > 70) {
          units.push({ text: current.trim(), isClause: true });
          current = clause;
        } else {
          current += (current ? ', ' : '') + clause;
        }
      }
      if (current.trim()) units.push({ text: current.trim(), isClause: false });
    } else {
      units.push({ text: trimmed, isClause: false });
    }
  }

  return units;
}

function speakWithModulation(text, btn) {
  const fullEmotion = detectEmotion(text);
  const units = splitIntoSpeechUnits(text);
  let index = 0;

  function speakNext() {
    if (index >= units.length) {
      resetAudioBtn(btn);
      if (musicPlaying) fadeMusic(0.010, 800);
      return;
    }

    const unit = units[index];
    if (!unit.text) { index++; speakNext(); return; }

    const sentenceEmotion = detectEmotion(unit.text);
    const emotion = sentenceEmotion.intensity > 0.5 ? sentenceEmotion : fullEmotion;
    const params = getEmotionParams(emotion.emotion, emotion.intensity, unit.text.length);

    const utterance = new SpeechSynthesisUtterance(unit.text);
    const voice = getPreferredVoice();
    if (voice) utterance.voice = voice;

    utterance.rate = params.rate;
    utterance.pitch = params.pitch;
    utterance.volume = params.volume || 1;

    const pause = unit.isClause ? Math.max(params.pause * 0.5, 350) : params.pause;

    utterance.onend = () => {
      index++;
      setTimeout(speakNext, pause);
    };

    utterance.onerror = () => {
      resetAudioBtn(btn);
      if (musicPlaying) fadeMusic(0.010, 800);
    };

    speechSynthesis.speak(utterance);
  }

  speakNext();
}

function toggleAudio(quoteId, btn) {
  if (currentAudioBtn === btn && currentUtterance) {
    stopAudio();
    return;
  }

  stopAudio();

  const chapter = quotesData.find(ch => ch.quotes.some(q => q.id === quoteId));
  const quote = chapter.quotes.find(q => q.id === quoteId);

  if (musicPlaying) fadeMusic(0.005, 600);

  setAudioBtnSpeaking(btn);
  currentAudioBtn = btn;
  currentUtterance = true;

  speakWithModulation(quote.quote, btn);
}

function fadeMusic(targetVol, duration) {
  if (!bgMusic) return;
  const startVol = bgMusic.volume;
  const diff = targetVol - startVol;
  const steps = 20;
  const stepTime = duration / steps;
  let step = 0;

  const interval = setInterval(() => {
    step++;
    bgMusic.volume = Math.max(0, Math.min(1, startVol + (diff * (step / steps))));
    if (step >= steps) clearInterval(interval);
  }, stepTime);
}

function setAudioBtnSpeaking(btn) {
  btn.classList.add('speaking');
  btn.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="6" y="4" width="4" height="16" rx="1"></rect>
      <rect x="14" y="4" width="4" height="16" rx="1"></rect>
    </svg>
    Stop
  `;
}

function resetAudioBtn(btn) {
  if (!btn) return;
  btn.classList.remove('speaking');
  btn.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
      <path class="audio-icon-waves" d="M15.54 8.46a5 5 0 0 1 0 7.08"></path>
      <path class="audio-icon-waves" d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
    </svg>
    Listen
  `;
  currentUtterance = null;
  currentAudioBtn = null;
}

function stopAudio() {
  speechSynthesis.cancel();
  if (musicPlaying) fadeMusic(0.010, 800);
  resetAudioBtn(currentAudioBtn);
}

/* ============ MOBILE ============ */
function setupMobile() {
  document.getElementById('mobileToggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.contains('open') ? closeMobile() : openMobile();
  });
  document.getElementById('mobileOverlay').addEventListener('click', closeMobile);
}

function openMobile() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('mobileToggle').classList.add('active');
  document.getElementById('mobileOverlay').classList.add('visible');
}

function closeMobile() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('mobileToggle').classList.remove('active');
  document.getElementById('mobileOverlay').classList.remove('visible');
}

init();

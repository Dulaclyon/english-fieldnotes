'use strict';

const siteTitle = document.title;
const library = document.querySelector('#library');
const knowledge = document.querySelector('#knowledge');
const films = document.querySelector('#films');
const filmLibrary = document.querySelector('#film-library');
const filmScenes = [...films.querySelectorAll('[data-film]')];
const reader = document.querySelector('#lesson');
const home = document.querySelector('#home');
const language = document.querySelector('#language');
const audioStatus = document.querySelector('#audio-status');
const lessonSearch = document.querySelector('#lesson-search');
const termSearch = document.querySelector('#term-search');
const filters = [...document.querySelectorAll('.filter')];
const navLinks = [...document.querySelectorAll('.site-nav a')];
const cards = [...document.querySelectorAll('[data-lesson-id]')];
const terms = [...document.querySelectorAll('.term')];
const templates = new Map(cards.map(card => {
  const id = card.dataset.lessonId;
  return [id, document.getElementById('lesson-' + id)];
}));
let track = 'all';
let backLink = '#library';
let feedbackTimer;
let playback = 0;
let reviewClip;

function readPreference(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('fieldnotes-' + key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function savePreference(key, value) {
  try {
    localStorage.setItem('fieldnotes-' + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

let hints = readPreference('hints', false) === true;
function storedCompletions() {
  const stored = readPreference('completed', []);
  return Array.isArray(stored) ? stored.filter(id => templates.has(id)) : [];
}
const completed = new Set(storedCompletions());
const unsavedCompletions = new Set();

function updateHints() {
  language.setAttribute('aria-pressed', String(hints));
  document.querySelectorAll('.translation').forEach(line => { line.hidden = !hints; });
}

function searchText(value) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
}

const lessonEntries = cards.map(card => ({
  card,
  text: searchText(card.textContent + ' ' + templates.get(card.dataset.lessonId).content.textContent),
}));
const termEntries = terms.map(card => ({ card, text: searchText(card.textContent) }));

function filterResults(entries, input, empty, include) {
  const tokens = searchText(input.value).split(' ').filter(Boolean);
  let visible = 0;
  for (const { card, text } of entries) {
    card.hidden = !include(card) || !tokens.every(token => text.includes(token));
    if (!card.hidden) visible += 1;
  }
  empty.hidden = visible > 0;
}

function renderLibrary() {
  filterResults(lessonEntries, lessonSearch, document.querySelector('#lesson-empty'),
    card => track === 'all' || card.dataset.track === track);
  filters.forEach(link => {
    if (link.dataset.track === track) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  });
}

function renderKnowledge() {
  filterResults(termEntries, termSearch, document.querySelector('#term-empty'), () => true);
}

const studyFocus = document.querySelector('#study-focus');
const savedFocus = readPreference('study-focus', 'daily');
studyFocus.value = ['daily', 'words', 'work'].includes(savedFocus) ? savedFocus : 'daily';
let lastLesson = readPreference('last-lesson', null);

function updateStudyDesk() {
  const plan = cards.filter(card => card.dataset.track === studyFocus.value);
  const remaining = plan.filter(card => !completed.has(card.dataset.lessonId));
  const recent = remaining.find(card => card.dataset.lessonId === lastLesson);
  const next = recent ?? remaining[0];
  document.querySelector('#study-progress').textContent =
    (plan.length - remaining.length) + ' of ' + plan.length + ' lessons complete';
  document.querySelector('#study-next-title').textContent =
    next ? next.querySelector('h3').textContent : 'Track complete';
  document.querySelector('#study-next-summary').textContent =
    next ? next.querySelector('h3 + p').textContent : 'Revisit a lesson below or choose another focus.';
  const nextLink = document.querySelector('#study-next');
  nextLink.hidden = !next;
  if (next) {
    nextLink.href = next.querySelector('a').href;
    nextLink.textContent = recent ? 'Resume lesson' : 'Start lesson';
  }
  document.querySelector('#study-outline').replaceChildren(...plan.map(card => {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = card.querySelector('a').href;
    link.textContent = card.querySelector('h3').textContent;
    item.append(link);
    if (completed.has(card.dataset.lessonId)) {
      const status = document.createElement('span');
      status.textContent = 'Complete';
      item.append(status);
    }
    return item;
  }));
}

studyFocus.addEventListener('change', () => {
  savePreference('study-focus', studyFocus.value);
  updateStudyDesk();
});

function updateProgress() {
  const progressText = completed.size + ' of ' + cards.length + ' lessons complete';
  document.querySelector('#progress').textContent = progressText;
  cards.forEach(card => {
    card.querySelector('a').textContent = completed.has(card.dataset.lessonId) ? '✓ Review lesson' : 'Open lesson';
  });
  updateStudyDesk();
}

function showAudioStatus(message) {
  clearTimeout(feedbackTimer);
  audioStatus.textContent = message;
  if (message) feedbackTimer = setTimeout(() => { audioStatus.textContent = ''; }, 6500);
}

function stopAudio() {
  playback += 1;
  reviewClip?.pause();
  reviewClip = undefined;
  window.speechSynthesis?.cancel();
  showAudioStatus('');
}

function speak(text, rate, americanOnly = false) {
  stopAudio();
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    showAudioStatus('Audio is unavailable in this browser. You can still practice aloud.');
    return;
  }
  const localVoices = window.speechSynthesis.getVoices().filter(
    voice => voice.localService === true && /^en(?:-|_|$)/i.test(voice.lang)
  );
  const voice = americanOnly
    ? localVoices.find(item => /^en[-_]US$/i.test(item.lang))
    : localVoices.find(item => /^en[-_](CA|US)$/i.test(item.lang)) ?? localVoices[0];
  if (!voice) {
    const languageName = americanOnly ? 'US English' : 'English';
    showAudioStatus('No local ' + languageName + ' voice is available. Try again after voices load, or practice aloud from the transcript.');
    return;
  }
  const current = playback;
  const passages = Array.isArray(text) ? text : [text];
  function playPassage(index) {
    if (current !== playback || index >= passages.length) return;
    const utterance = new SpeechSynthesisUtterance(passages[index]);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = rate;
    utterance.onend = () => playPassage(index + 1);
    utterance.onerror = () => {
      if (current === playback) showAudioStatus('The local voice could not play. You can still practice aloud.');
    };
    window.speechSynthesis.speak(utterance);
  }
  playPassage(0);
}

function renderLesson(id) {
  const template = templates.get(id);
  reader.replaceChildren(template.content.cloneNode(true));
  const back = reader.querySelector('[data-back]');
  back.href = backLink;
  back.textContent = backLink === '#home' ? '← Back to home' : '← Back to lessons';
  const heading = reader.querySelector('h2');
  document.title = heading.textContent + ' | ' + siteTitle;
  const complete = reader.querySelector('#complete');
  const nextLink = reader.querySelector('[data-next]');
  const currentCard = cards.find(card => card.dataset.lessonId === id);
  const next = cards.find(card => card !== currentCard &&
    card.dataset.track === currentCard.dataset.track && !completed.has(card.dataset.lessonId));
  if (next) {
    nextLink.href = '#lesson/' + next.dataset.lessonId;
    nextLink.textContent = 'Practice next: ' + next.querySelector('h3').textContent;
  }
  nextLink.hidden = !next || !completed.has(id);
  if (completed.has(id) && !unsavedCompletions.has(id)) {
    complete.textContent = '✓ Lesson complete';
    complete.disabled = true;
  }
  complete.onclick = () => {
    completed.add(id);
    unsavedCompletions.add(id);
    for (const storedId of storedCompletions()) completed.add(storedId);
    const saved = savePreference('completed', [...completed]);
    if (saved) unsavedCompletions.clear();
    updateProgress();
    nextLink.hidden = !next;
    complete.textContent = saved ? '✓ Lesson complete' : 'Retry saving completion';
    complete.disabled = saved;
    reader.querySelector('#saved').textContent = saved ? 'Lesson marked complete.' :
      'Completed for this visit. Browser storage could not save it. Select the button to retry.';
  };
  reader.querySelector('form').onsubmit = event => {
    event.preventDefault();
    const selected = new FormData(event.currentTarget).get('answer');
    const correct = selected === template.dataset.answer;
    reader.querySelector('#result').textContent = correct ?
      'Correct. ' + reader.querySelector('[data-meaning]').textContent :
      'Try again. Read the phrase explanation above for a hint.';
  };
  updateHints();
  heading.focus();
  window.scrollTo(0, 0);
}

reader.addEventListener('click', event => {
  const jump = event.target.closest('[data-jump]');
  if (jump) {
    const section = reader.querySelector(`[data-section="${jump.dataset.jump}"]`);
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: 'start' });
    return;
  }
  if (event.target.closest('[data-hide-review]')) {
    stopAudio();
    reader.querySelectorAll('.review-item').forEach(item => { item.open = false; });
    reader.querySelector('.review-item summary')?.focus();
    return;
  }
  const reviewButton = event.target.closest('[data-review-audio]');
  if (reviewButton) {
    stopAudio();
    const clip = new Audio(reviewButton.dataset.reviewAudio);
    reviewClip = clip;
    clip.play().catch(() => {
      if (reviewClip === clip) showAudioStatus('The practice clip could not play.');
    });
    return;
  }
});

document.querySelector('main').addEventListener('click', event => {
  const button = event.target.closest('[data-audio]');
  if (!button) return;
  if (button.dataset.audio === 'stop') {
    stopAudio();
    return;
  }
  const stage = button.closest('.stage');
  const lines = [...stage.querySelectorAll('[data-spoken-line]')].map(line => line.textContent);
  const isFilm = films.contains(stage);
  const passages = stage.querySelector('.speech-passage') ?
    lines.flatMap(line => line.split(/(?<=[.!?;])\s+/)) : isFilm ? lines : lines.join(' ');
  speak(passages, button.dataset.audio === 'slow' ? .72 : 1, isFilm);
});

function route() {
  stopAudio();
  const hash = window.location.hash;
  const id = hash.startsWith('#lesson/') ? hash.slice(8) : '';
  const isLesson = templates.has(id);
  const isKnowledge = hash === '#knowledge' || hash.startsWith('#knowledge/');
  const isFilms = hash === '#films' || hash.startsWith('#films/');
  const selected = filters.find(link => link.hash === hash);
  const atHome = !hash || hash === '#home';
  reader.hidden = !isLesson;
  knowledge.hidden = !isKnowledge;
  films.hidden = !isFilms;
  library.hidden = atHome || isLesson || isKnowledge || isFilms;
  home.hidden = !atHome;
  navLinks.forEach(link => {
    const active = (atHome && link.hash === '#home') || (isKnowledge && link.hash === '#knowledge') ||
      (isFilms && link.hash === '#films') ||
      (hash === '#track/words' && link.hash === '#track/words') ||
      (!atHome && !isKnowledge && !isFilms && hash !== '#track/words' && link.hash === '#library');
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (isLesson) {
    lastLesson = id;
    savePreference('last-lesson', id);
    updateStudyDesk();
    renderLesson(id);
    return;
  }
  reader.replaceChildren();
  document.title = siteTitle;
  if (isFilms) {
    const scene = filmScenes.find(film => '#films/' + film.dataset.film === hash);
    filmLibrary.hidden = Boolean(scene);
    filmScenes.forEach(film => { film.hidden = film !== scene; });
    const heading = scene?.querySelector('h2') ?? document.querySelector('#films-title');
    document.title = heading.textContent + ' | ' + siteTitle;
    heading.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    return;
  }
  if (isKnowledge) {
    const term = terms.find(card => '#knowledge/' + card.id.slice(5) === hash);
    if (term) termSearch.value = '';
    renderKnowledge();
    (term ?? document.querySelector('#knowledge-title')).focus();
    return;
  }
  track = selected?.dataset.track ?? 'all';
  backLink = atHome ? '#home' : selected?.hash ?? '#library';
  document.querySelector('#library-title').textContent = track === 'all' ? 'Browse lessons' : track === 'words' ? 'Speeches & Readings' : selected.textContent;
  renderLibrary();
  if (hash) document.querySelector(atHome ? '#title' : '#library-title').focus();
}

lessonSearch.addEventListener('input', renderLibrary);
termSearch.addEventListener('input', renderKnowledge);
language.addEventListener('click', () => {
  hints = !hints;
  if (!savePreference('hints', hints)) showAudioStatus('Your language setting could not be saved for the next visit.');
  updateHints();
});
window.addEventListener('hashchange', route);
window.addEventListener('pagehide', stopAudio);
updateProgress();
updateHints();
route();

/**
 * Lightweight i18n for the UI shell.
 *
 * Usage:
 *   - In HTML, mark elements with `data-i18n="key"` (or
 *     `data-i18n-placeholder`, `data-i18n-aria-label`,
 *     `data-i18n-html` for strings that contain `<em>` emphasis; no other
 *     markup is parsed).
 *   - Call `applyDom()` once on load and again whenever the locale changes.
 *   - In JS, use `t('key', { name: 'Mina' })` for dynamic strings.
 *
 * Only two locales are supported: Korean (ko, default) and English (en).
 * State persists in localStorage.
 */

const STORAGE_KEY = 'supertonic.uiLocale';
const SUPPORTED = ['ko', 'en'];

export const STRINGS = {
  page_title: {
    ko: '슈퍼토닉: 내 기기에서 바로 글을 목소리로',
    en: 'Supertonic: Turn text into speech, right on your device'
  },
  meta_description: {
    ko: '브라우저 안에서 바로 작동하는 텍스트 음성 변환. 한국어, 영어, 일본어를 포함한 31개 언어를 지원합니다.',
    en: 'Text to speech that runs in your browser. Supports 31 languages, including Korean, English, and Japanese.'
  },
  topbar_source: { ko: '소스 보기', en: 'View source' },
  topbar_cli: {
    ko: '명령줄(CLI)',
    en: 'Command line'
  },

  hero_h1_html: {
    ko: '글을 <em>목소리</em>로, 내 기기에서 바로',
    en: 'Turn text into a <em>voice</em>, right on your device'
  },
  hero_sub: {
    ko: '원하는 문장을 붙여넣거나 파일을 열고, 목소리를 골라보세요. 작성하신 내용은 브라우저 밖으로 나가지 않습니다.',
    en: 'Paste a sentence or open a file, then pick a voice. Your text never leaves your browser.'
  },

  section_language: { ko: '언어', en: 'Language' },
  section_voice: { ko: '목소리', en: 'Voice' },
  section_text: { ko: '본문', en: 'Text' },
  section_settings: {
    ko: '속도와 품질',
    en: 'Speed and quality'
  },
  language_more: { ko: '다른 언어', en: 'More languages' },
  language_na: { ko: '언어 지정 안 함', en: 'Not specified' },
  lang_mismatch: {
    ko: '본문은 {found}로 보이는데 {chosen} 발음으로 읽도록 설정되어 있습니다.',
    en: 'This looks like {found}, but it is set to be read as {chosen}.'
  },
  lang_switch: { ko: '{found}로 바꾸기', en: 'Switch to {found}' },

  text_placeholder: {
    ko: '여기를 누르고 읽을 글을 쓰거나 붙여넣으세요.',
    en: 'Click here, then type or paste the text to read aloud.'
  },
  text_dragover: { ko: '놓으면 본문에 불러옵니다', en: 'Release to load into the text box' },
  text_replaced: { ko: '본문을 바꿨습니다.', en: 'Text replaced.' },
  text_clear: {
    ko: '모두 지우기',
    en: 'Clear all'
  },
  text_cleared: {
    ko: '본문을 모두 지웠습니다.',
    en: 'Text cleared.'
  },
  undo: { ko: '되돌리기', en: 'Undo' },

  file_pick_link: { ko: '.txt / .docx 열기', en: 'Open .txt / .docx' },
  presets_aria: { ko: '예시 문장', en: 'Example sentences' },
  preset_label: { ko: '예시 {n}', en: 'Example {n}' },
  tags_aria: { ko: '커서 위치에 표현 넣기', en: 'Insert an expression at the cursor' },
  tag_laugh: { ko: '웃음', en: 'Laugh' },
  tag_breath: { ko: '숨소리', en: 'Breath' },
  tag_sigh: { ko: '한숨', en: 'Sigh' },
  tag_hint_laugh: {
    ko: '<laugh>는 글자로 읽지 않습니다. 그 자리에 웃음소리를 넣습니다.',
    en: '<laugh> is not read out. It adds a laugh at that spot.'
  },
  tag_hint_breath: {
    ko: '<breath>는 글자로 읽지 않습니다. 그 자리에 숨소리를 넣습니다.',
    en: '<breath> is not read out. It adds a breath at that spot.'
  },
  tag_hint_sigh: {
    ko: '<sigh>는 글자로 읽지 않습니다. 그 자리에 한숨을 넣습니다.',
    en: '<sigh> is not read out. It adds a sigh at that spot.'
  },

  char_count_ko: { ko: '{chars} 글자', en: '{chars} characters' },
  char_count_en: { ko: '{words} 단어 · {chars} 글자', en: '{words} words, {chars} characters' },

  advanced_quality: { ko: '품질 (단계 수)', en: 'Quality (steps)' },
  advanced_quality_hint: { ko: '높일수록 다듬는 횟수가 늘어 오래 걸립니다.', en: 'More refinement passes take longer.' },
  advanced_speed: { ko: '속도', en: 'Speed' },
  advanced_speed_hint: {
    ko: '왼쪽으로 옮기면 천천히 읽습니다.',
    en: 'Move left to read more slowly.'
  },

  btn_speak: { ko: '음성으로 변환', en: 'Convert to speech' },
  btn_speak_changed: {
    ko: '바꾼 설정으로 변환',
    en: 'Convert with new settings'
  },
  btn_speak_again: {
    ko: '다시 변환',
    en: 'Convert again'
  },
  btn_download_speak: { ko: '모델을 받고 변환', en: 'Get the model and convert' },
  btn_resume_speak: { ko: '이어받고 변환', en: 'Resume and convert' },
  btn_cancel: { ko: '취소', en: 'Cancel' },

  dock_checking: { ko: '저장된 음성 모델을 확인하고 있습니다.', en: 'Checking for a saved voice model.' },
  dock_absent: {
    ko: '처음 한 번만 음성 모델 {total}MB를 내려받습니다. 다음부터는 바로 변환합니다.',
    en: 'The first run downloads a {total} MB voice model, once. After that it converts right away.'
  },
  dock_resume: {
    ko: '음성 모델 {total}MB 중 {saved}MB를 받아 두었습니다. 나머지만 이어서 받습니다.',
    en: '{saved} of {total} MB of the voice model is saved. Only the rest will be downloaded.'
  },
  dock_ready: {
    ko: '바로 변환할 수 있습니다.',
    en: 'Ready to convert.'
  },
  dock_done: {
    ko: '음성이 완성되었습니다.',
    en: 'Your audio is ready.'
  },
  dock_hear: { ko: '음성 듣기', en: 'Listen' },
  dock_voice: { ko: '{name} 목소리로 만듭니다.', en: 'Uses the {name} voice.' },
  dock_changed: {
    ko: '목소리나 설정을 바꿨습니다. 다시 변환하면 새 음성에 적용됩니다.',
    en: 'The voice or settings changed. Convert again to hear the difference.'
  },
  dock_download: { ko: '음성 모델 내려받는 중 {saved} / {total}MB', en: 'Downloading the voice model, {saved} of {total} MB' },
  dock_prepare: { ko: '음성 모델을 준비하는 중입니다.', en: 'Preparing the voice model.' },
  dock_generate: { ko: '음성 만드는 중 {chunk} / {chunks} 구간', en: 'Generating part {chunk} of {chunks}' },
  dock_cancelling: { ko: '취소하는 중입니다.', en: 'Cancelling.' },
  phase_download: { ko: '음성 모델을 내려받는 중입니다.', en: 'Downloading the voice model.' },
  phase_prepare: { ko: '음성 모델을 준비하는 중입니다.', en: 'Preparing the voice model.' },
  phase_generate: { ko: '음성을 만드는 중입니다.', en: 'Generating the audio.' },
  phase_done: { ko: '음성을 만들었습니다.', en: 'The audio is ready.' },
  dock_bar_aria: { ko: '진행률', en: 'Progress' },
  time_left_seconds: { ko: '약 {n}초 남았습니다.', en: 'About {n} s left.' },
  time_left_minutes: { ko: '약 {n}분 남았습니다.', en: 'About {n} min left.' },
  model_not_persisted: {
    ko: '브라우저 저장 공간을 쓸 수 없어 이 탭을 닫으면 모델이 사라집니다.',
    en: 'Browser storage is unavailable, so the model is lost when this tab closes.'
  },
  unsupported_characters: {
    ko: '모델이 읽지 못하는 글자가 있습니다: {chars}',
    en: 'The model cannot read these characters: {chars}'
  },

  loader_error: { ko: '모델을 불러오지 못했습니다. {error}', en: 'Could not load the model. {error}' },
  error_no_text: { ko: '소리 내어 읽을 문장을 입력해 주세요.', en: 'Please enter some words to read aloud.' },
  error_network: {
    ko: '연결이 끊겨 모델을 다 받지 못했습니다. 다시 누르면 받은 곳부터 이어집니다.',
    en: 'The connection dropped before the model finished. Try again to continue where it stopped.'
  },
  error_offline: {
    ko: '인터넷에 연결되어 있지 않습니다. 연결한 뒤 다시 누르면 받은 곳부터 이어집니다.',
    en: 'You are offline. Reconnect and try again to continue where it stopped.'
  },
  error_model_server: {
    ko: '모델 서버가 응답하지 않습니다. 잠시 뒤 다시 시도해 주세요. ({error})',
    en: 'The model server did not respond properly. Please try again later. ({error})'
  },
  error_gpu_lost: {
    ko: '그래픽 장치와의 연결이 끊겨 멈췄습니다. 다시 누르면 WebAssembly로 실행합니다.',
    en: 'The connection to the graphics device was lost. Try again to run on WebAssembly instead.'
  },
  error_preview: { ko: '미리듣기를 재생하지 못했습니다. {error}', en: 'Could not play the preview. {error}' },
  error_sample: {
    ko: '견본 음성을 재생하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 눌러 주세요.',
    en: 'Could not play the sample. Check your connection and try again.'
  },
  error_generation: { ko: '음성을 만들지 못했습니다. {error}', en: 'Could not generate the audio. {error}' },
  error_file_empty: { ko: '파일에 읽을 글자가 없습니다.', en: 'The file has no text in it.' },
  'error_file_too-large': { ko: '10MB 이하의 파일만 열 수 있습니다.', en: 'Files can be up to 10 MB.' },
  error_file_unsupported: {
    ko: '.txt 또는 .docx 파일만 지원합니다.',
    en: 'Only .txt and .docx files are supported.'
  },
  error_file_unreadable: {
    ko: '파일을 읽지 못했습니다. .txt로 저장한 뒤 다시 열어 주세요.',
    en: 'Could not read the file. Save it as .txt and try again.'
  },

  output_title: { ko: '만든 음성', en: 'Your audio' },
  output_empty: {
    ko: '변환한 음성이 여기에 쌓입니다. 이 브라우저에만 저장되고, 새로고침해도 남아 있습니다.',
    en: 'Audio you generate appears here. It is stored only in this browser and survives a reload.'
  },
  output_gen_stat: { ko: '{seconds}초 만에 생성', en: 'Generated in {seconds} s' },
  btn_download: { ko: 'WAV 저장', en: 'Save WAV' },
  btn_open_tab: { ko: '새 탭에서 열기', en: 'Open in new tab' },
  transcript_toggle: { ko: '원문 전체', en: 'Full text' },
  transcript_close: { ko: '원문 접기', en: 'Hide full text' },
  clip_play: { ko: '재생', en: 'Play' },
  clip_pause: { ko: '일시정지', en: 'Pause' },
  clip_seek: { ko: '재생 위치', en: 'Playback position' },
  clip_speed: { ko: '{speed}배속', en: '{speed}x speed' },
  clip_reuse: { ko: '다시 편집', en: 'Edit again' },
  clip_delete: { ko: '삭제', en: 'Delete' },
  clips_note: {
    ko: '공개할 때는 기계가 만든 음성이라고 밝혀야 합니다.',
    en: 'If you publish it, say that the voice is machine-generated.'
  },
  clips_clear: { ko: '모두 삭제', en: 'Delete all' },
  clips_removed: { ko: '음성 {count}개를 삭제했습니다.', en: 'Deleted {count} clip(s).' },

  storage_title: { ko: '이 브라우저에 저장된 항목', en: 'Stored in this browser' },
  storage_model: { ko: '음성 모델 {size}MB', en: 'Voice model, {size} MB' },
  storage_model_running: {
    ko: '음성 모델 {size}MB, {backend}로 실행 중',
    en: 'Voice model, {size} MB, running on {backend}'
  },
  storage_model_none: { ko: '음성 모델 없음', en: 'No voice model' },
  storage_clips: { ko: '만든 음성 {count}개, {size}MB', en: '{count} clip(s), {size} MB' },
  storage_clips_unsaved: {
    ko: '만든 음성 {count}개. 저장하지 못했으니 필요한 음성은 WAV로 저장해 주세요.',
    en: '{count} clip(s). They could not be stored, so save the ones you need as WAV.'
  },
  model_forget: { ko: '모델 삭제', en: 'Delete model' },
  model_forget_confirm: {
    ko: '음성 모델 {size}MB를 삭제할까요? 다시 쓰려면 새로 내려받아야 합니다.',
    en: 'Delete the {size} MB voice model? You will need to download it again to use it.'
  },
  model_forgotten: { ko: '음성 모델을 삭제했습니다.', en: 'Voice model deleted.' },

  footer_html: {
    ko: 'Supertonic 3 모델로 동작합니다. WebGPU 또는 WebAssembly로 기기 안에서 직접 실행되며, 계정과 API 키가 필요 없습니다.',
    en: 'Powered by the Supertonic 3 model. Runs directly on your device via WebGPU or WebAssembly, with no account or API key required.'
  },
  cli_title: {
    ko: '명령줄(CLI)에서도 쓸 수 있습니다',
    en: 'Also on the command line (CLI)'
  },
  cli_body: {
    ko: 'macOS, Windows, Linux 터미널에서 같은 목소리로 WAV 파일을 만듭니다. Node.js 18.3 이상과 Git이 필요하고, 설치할 때 음성 모델 약 380MB를 내려받습니다.',
    en: 'Make WAV files with the same voices from a terminal on macOS, Windows, or Linux. It needs Node.js 18.3 or later and Git, and the install downloads a voice model of about 380 MB.'
  },
  cli_docs: {
    ko: '사용법과 옵션 전체 보기',
    en: 'See usage and all options'
  },
  cli_copy: {
    ko: '명령 복사',
    en: 'Copy commands'
  },
  cli_copied: {
    ko: '설치 명령을 복사했습니다.',
    en: 'Install commands copied.'
  },
  cli_copy_failed: {
    ko: '복사하지 못했습니다. 명령을 직접 선택해 복사해 주세요.',
    en: 'Could not copy. Please select the commands and copy them.'
  },
  license_title: {
    ko: '라이선스',
    en: 'License'
  },
  license_code: {
    ko: '앱 코드: MIT',
    en: 'App code: MIT'
  },
  license_model: {
    ko: '음성 모델: OpenRAIL-M',
    en: 'Voice model: OpenRAIL-M'
  },
  license_note: {
    ko: '모델 라이선스에는 상업적 이용을 금지하는 조항이 없습니다. 다만 금지된 용도가 있고, 만든 음성을 공개할 때는 기계가 만든 음성이라고 밝혀야 합니다.',
    en: 'The model license has no clause against commercial use. It does forbid some uses, and audio you publish must be disclosed as machine-generated.'
  },

  gender_male: { ko: '남', en: 'M' },
  gender_female: { ko: '여', en: 'F' },
  voice_desc_F1: { ko: '맑고 깨끗한 여성 톤', en: 'Bright & clear female tone' },
  voice_desc_F2: { ko: '차분하고 따뜻한 여성 톤', en: 'Warm & gentle female tone' },
  voice_desc_F3: { ko: '자연스럽고 친근한 여성 톤', en: 'Natural & friendly female tone' },
  voice_desc_M1: { ko: '신뢰감 있고 부드러운 남성 톤', en: 'Soft & trustworthy male tone' },
  voice_desc_M2: { ko: '지적이고 차분한 남성 톤', en: 'Calm & intellectual male tone' },
  voice_desc_M3: { ko: '에너지 넘치는 남성 톤', en: 'Energetic & bold male tone' },
  voice_preview: { ko: '{name} 목소리 듣고 고르기', en: 'Hear and pick the {name} voice' },
  voice_preview_stop: { ko: '{name} 미리듣기 멈추기', en: 'Stop the {name} preview' },

  locale_toggle_aria: { ko: '표시 언어 전환', en: 'Switch display language' }
};

function readStoredLocale() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (SUPPORTED.includes(v)) return v;
  } catch (_) {
    /* storage may be blocked (private mode) — fall through */
  }
  return 'ko';
}

let currentLocale = readStoredLocale();

export function getLocale() {
  return currentLocale;
}

export function setLocale(loc) {
  if (!SUPPORTED.includes(loc) || loc === currentLocale) return;
  currentLocale = loc;
  try { localStorage.setItem(STORAGE_KEY, loc); } catch (_) {}
  window.dispatchEvent(new CustomEvent('locale-changed', { detail: loc }));
}

function interpolate(str, params) {
  if (!params) return str;
  return str.replace(/\{(\w+)\}/g, (_, k) => (k in params ? params[k] : `{${k}}`));
}

export function t(key, params) {
  const entry = STRINGS[key];
  if (!entry) return key;
  const raw = entry[currentLocale] ?? entry.ko ?? key;
  return interpolate(raw, params);
}

/** A language tag's name in the interface language, e.g. 'es' -> '스페인어'. */
export function languageName(lang) {
  if (lang === 'na') return t('language_na');
  return new Intl.DisplayNames([currentLocale], { type: 'language' }).of(lang);
}

/**
 * Build nodes for a `*_html` string without parsing HTML. Only `<em>` is
 * honoured; everything else is inserted as text.
 */
function toEmphasisNodes(str) {
  const nodes = [];
  const parts = str.split(/<em>(.*?)<\/em>/);
  parts.forEach((part, i) => {
    if (!part) return;
    if (i % 2 === 1) {
      const em = document.createElement('em');
      em.textContent = part;
      nodes.push(em);
    } else {
      nodes.push(document.createTextNode(part));
    }
  });
  return nodes;
}

export function applyDom(root = document) {
  document.documentElement.lang = currentLocale;
  document.querySelector('meta[name="description"]').content = t('meta_description');
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  root.querySelectorAll('[data-i18n-html]').forEach((el) => {
    el.replaceChildren(...toEmphasisNodes(t(el.dataset.i18nHtml)));
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  });
  root.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
    el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel));
  });
}

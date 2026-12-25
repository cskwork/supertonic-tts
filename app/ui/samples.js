// Ready-made text for the three languages the interface was written for.
export const SAMPLES = {
  en: {
    preview: "Hi. This is a quick voice sample, so you can hear me before you generate your full audio.",
    presets: [
      "Welcome to our product demo. Today, we will explore three key features that save you hours of work each week.",
      "The early morning fog lifted slowly over the harbor, revealing fishing boats and the soft glow of sunrise on the water.",
      "Thanks for tuning in. Don't forget to like, comment, and subscribe. We will see you in the next episode."
    ]
  },
  ko: {
    preview: "안녕하세요. 이 목소리가 마음에 드시는지 짧게 미리 들려드릴게요.",
    presets: [
      "오늘은 새로 출시된 기능 세 가지를 함께 살펴보겠습니다. 끝까지 시청해 주세요.",
      "봄바람이 부는 오후, 공원 벤치에 앉아 따뜻한 햇살을 즐기는 것만큼 좋은 일은 없다.",
      "오디오북을 만들고 싶으신가요? 텍스트를 붙여넣고 음성을 선택한 다음, 생성 버튼만 누르면 됩니다."
    ]
  },
  ja: {
    preview: "こんにちは。本番の音声を作る前に、私の声を短くお試しください。",
    presets: [
      "本日は新機能を三つご紹介します。最後までお付き合いください。",
      "春の午後、公園のベンチで暖かい日差しを浴びる、そんな時間がいちばん好きです。",
      "ナレーションを自動で作りたい方は、テキストを貼り付けて声を選び、再生ボタンを押すだけです。"
    ]
  }
};

/** The recorded `preview` text. scripts/make-voice-samples.mjs makes the files. */
export function voiceSampleUrl(lang, voiceId) {
  return new URL(`./voice-samples/${lang}-${voiceId}.mp3`, import.meta.url).href;
}

/** Position of `text` among the samples of `lang`, or -1 when it is the user's own. */
export function sampleIndex(text, lang) {
  return SAMPLES[lang]?.presets.indexOf(text.trim()) ?? -1;
}

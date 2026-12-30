<div align="center">

<img src="images/cover.png" alt="Meeting Copilot — مساعد الميتنج" width="100%">

# Meeting Copilot — مساعد الميتنج

**أنا فاشل في الإنجليزي. بس فاجر في حل المشاكل.**

إضافة كروم بتقعد جنبك في Google Meet زي الصاحب الجدع اللي بيهمس في ودنك:
هو قال ايه، يعني ايه بالمصري، وترد تقول ايه بإنجليزي بسيط تقدر تقوله فعلًا.

[![Version](https://img.shields.io/badge/version-0.26.0-blue)](manifest.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-yellow)](#التثبيت)
[![Tests](https://img.shields.io/badge/tests-132%20passing-brightgreen)](#الحالة-بصراحة)

[**⬇️ نزّل الإضافة**](https://github.com/Ka2410/meeting-copilot/archive/refs/heads/main.zip) ·
[طريقة التثبيت](#التثبيت) ·
[الخصوصية](#الخصوصية--اقرأ-دي) ·
[English](#english)

</div>

---

## المشكلة

دخلت ميتنج إنجليزي، والراجل بيكلم بسرعة الصاروخ.
أنا لسه بترجم أول جملة كلمة كلمة، وهو وصل للسؤال التالت.
وشي بيقول: أنا فاهم كل حاجة 😌 ودماغي بتقول: احنا فين أصلًا؟ 🤯

المشكلة ماكانتش إني ما أعرفش أرد. المشكلة إن الكلام بيجري، وأنا لسه واقف عند أول جملة.
فبدل ما أكمل تمثيل، بنيت حل.

## بتعمل ايه؟

| اللحظة | الأداة بتعمل ايه |
|---|---|
| هو بيتكلم | **قال → يعني:** ترجمة مصري فورية لكابشن Meet، من غير زحمة |
| هو سألك سؤال | **رد مقترح:** ردين قصيرين بإنجليزي بسيط (12 كلمة أو أقل) + معنى كل رد + نطقه بحروف عربي «قولها» |
| انت عايز تسأل | **عايز أسأل:** اكتب سؤالك بالمصري، تاخده إنجليزي قصير بصياغتين مع النطق |
| عندك فكرة رد | **أكتب ردي:** اكتبها بالمصري، تتصاغ إنجليزي بسيط من غير ما يتغير معناك |
| توهت خالص | **إنقاذ يدوي:** جمل جاهزة تنقذك — الزر ما بيفتحش لوحده أبدًا، انت اللي تفتحه |
| حد بيشرح وانت بتسمع | **وضع العرض:** ترجمة بس، من غير ردود تزحمك |
| الميتنج خلص | **خلّصنا:** خلاصة + ذاكرة محلية على جهازك تساعدك في الميتنج اللي بعده |

<div align="center">
<img src="images/sidepanel.png" alt="لوحة مساعد الميتنج: قال، يعني، رد مقترح" width="380">
<br>
<img src="images/before-after.png" alt="قبل وبعد مساعد الميتنج" width="100%">
</div>

## التثبيت

1. [نزّل الإضافة ZIP](https://github.com/Ka2410/meeting-copilot/archive/refs/heads/main.zip) وفك ضغطها في فولدر ثابت.
2. افتح `chrome://extensions` في كروم.
3. فعّل **Developer mode** (وضع المطوّر) من فوق على اليمين.
4. دوس **Load unpacked** واختار فولدر الإضافة (اللي فيه `manifest.json`).
5. افتح Google Meet، شغّل الكابشن الإنجليزي (**CC**)، وافتح لوحة الإضافة من الشريط الجانبي.

## مفتاح Gemini

- الإضافة بتشتغل بمفتاح Gemini **بتاعك انت**. هات مفتاح من [Google AI Studio](https://aistudio.google.com/apikey) وحطه في إعدادات الإضافة.
- المفتاح بيتحفظ محليًا على جهازك بس (`chrome.storage.local`)، ومش بيتبعت لأي مكان غير Google.
- في الإعدادات حقل **سياق الميتنج**: اكتب فيه انت مين وخبرتك والشركة/الدور، عشان الردود المقترحة تبقى على مقاسك. مثال:
  `أنا سارة، مطوّرة فرونت إند خبرة سنتين React. دي مقابلة لدور ريموت في شركة X.`

## الخصوصية — اقرأ دي

- نص الكابشن بيتبعت لـ Google (Gemini) عشان الترجمة والردود. **ما تستخدمش الإضافة في ميتنج سري.**
- في زر «إيقاف الإرسال» بيوقف أي إرسال فورًا.
- ذاكرة الاجتماعات محلية على جهازك، وملخص صغير منها بيتبعت مع طلبات الترجمة عشان الردود تبقى أذكى — تقدر تمسح الذاكرة من الإعدادات في أي وقت.
- الإضافة مش بتسجل صوت ومش بتدخل الميتنج كضيف؛ بتقرأ الكابشن اللي Meet بيعرضه أصلًا.

## الحالة بصراحة

الأداة دي ما اتولدتش حلوة كده. اتبنت واتطورت من ميتنجات حقيقية:
كل مرة أتزنق فيها، أرجع أصلحها. مرة الكابشن يتلخبط، مرة كلامي أنا يترجم،
مرة الرد يختفي وأنا بتكلم. كل زنقة بقت نسخة أذكى، لحد النسخة **26** و**132 اختبار ناجح**.

ولسه بتتطور. كابشن Google Meet بيتغير من وقت للتاني، فممكن قراءة الكابشن
تتأثر لو جوجل غيّرت شكل الصفحة. هي مساعد فهم ورد، مش بديل إنك تتكلم بنفسك.

أهم حاجة فهمتها وأنا ببنيها:
**الأداة الشاطرة مش اللي تزحم عينك بمعلومات. الأداة الشاطرة اللي تقولك
الحاجة الصح في اللحظة الصح، وتسكت بعدها.**

## ساعدها تكبر ⭐

لو الأداة أنقذتك في ميتنج، دوس **Star** ⭐ على المستودع.
ولو وقعت في زنقة جديدة، افتح [Issue](https://github.com/Ka2410/meeting-copilot/issues)
وقولي حصل ايه — كل زنقة حقيقية هي النسخة الجاية.

## صاحب الأداة

**Karam Rabie** — Full-Stack Developer من مصر، بيبني أدوات تحل مشاكل حقيقية وقع فيها بنفسه.

- 🌐 [Portfolio](https://ka2410.github.io/Karam_Portfolio/)
- 💼 [LinkedIn](https://www.linkedin.com/in/karam-rabie/)
- 𝕏 [@ka__2410](https://x.com/ka__2410)

## الرخصة

[MIT](LICENSE) — استخدمها وعدّلها وشاركها بحرية.

---

## English

A Chrome extension that sits beside you in Google Meet and whispers:
what they said, what it means in Egyptian Arabic, and a short simple
English reply you can actually say — with Arabic-letter pronunciation.

**Features:** live caption translation (said → meaning → reply),
«عايز أسأل» (type your question in Arabic, get simple English
phrasings), «أكتب ردي» (phrase your own reply idea), a manual-only
rescue button with ready phrases, local meeting memory saved on your
device, and a presentation mode that only translates while someone
else is presenting.

**Install:** [download the ZIP](https://github.com/Ka2410/meeting-copilot/archive/refs/heads/main.zip)
and unzip, open `chrome://extensions`, enable Developer mode, click
**Load unpacked**, pick the folder. In Google Meet, turn on English
captions (CC) and open the side panel.

**Gemini key:** bring your own key from Google AI Studio; it is stored
locally on your device only. Write who you are and what the meeting is
in the «سياق الميتنج» settings field so suggested replies fit you.

**Privacy:** caption text is sent to Google (Gemini) for translation —
do not use it in confidential meetings. A stop-sending toggle halts
all sending instantly. Meeting memory stays local and can be cleared
in settings. No audio recording; it only reads captions Meet already
shows.

**Honest status:** built and iterated from real meetings (v26, 132
tests), still evolving. Google Meet's caption DOM can change and may
affect capture.

**License:** MIT.

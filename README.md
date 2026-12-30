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
[المميزات](#المميزات) ·
[التثبيت](#التثبيت) ·
[الخصوصية](#الخصوصية) ·
[English](#english)

</div>

---

## المحتويات

- [المشكلة](#المشكلة)
- [شكلها عامل ازاي؟](#شكلها-عامل-ازاي)
- [المميزات](#المميزات)
- [التثبيت](#التثبيت)
- [مفتاح Gemini وسياق الميتنج](#مفتاح-gemini-وسياق-الميتنج)
- [الخصوصية](#الخصوصية)
- [الحالة بصراحة](#الحالة-بصراحة)
- [أسئلة شائعة](#أسئلة-شائعة)
- [صاحب الأداة](#صاحب-الأداة)

---

## المشكلة

دخلت ميتنج إنجليزي، والراجل بيكلم بسرعة الصاروخ.
أنا لسه بترجم أول جملة كلمة كلمة، وهو وصل للسؤال التالت.

> وشي بيقول: أنا فاهم كل حاجة 😌
> ودماغي بتقول: احنا فين أصلًا؟ 🤯

المشكلة ماكانتش إني ما أعرفش أرد.
المشكلة إن الكلام بيجري، وأنا لسه واقف عند أول جملة.

**فبدل ما أكمل تمثيل، بنيت حل.**

---

## شكلها عامل ازاي؟

<div align="center">

<img src="images/sidepanel.png" alt="لوحة مساعد الميتنج: قال، يعني، رد مقترح" width="380">

<img src="images/before-after.png" alt="قبل وبعد مساعد الميتنج" width="100%">

</div>

---

## المميزات

|  |  |
|---|---|
| <img src="images/features/01-said-meaning-reply.png" width="100%"><br>**قال ← يعني ← رد**<br>ترجمة مصري فورية ورد إنجليزي بسيط مع النطق «قولها» | <img src="images/features/02-ask.png" width="100%"><br>**عايز أسأل**<br>اكتب سؤالك بالمصري وخده إنجليزي بصياغتين |
| <img src="images/features/03-write-reply.png" width="100%"><br>**أكتب ردي**<br>فكرة ردك بالمصري تتصاغ إنجليزي من غير ما يتغير معناك | <img src="images/features/04-rescue.png" width="100%"><br>**إنقاذ يدوي**<br>جمل جاهزة لما تتوه، والزر ما بيفتحش لوحده أبدًا |
| <img src="images/features/05-presentation.png" width="100%"><br>**وضع العرض**<br>حد بيشرح؟ ترجمة بس من غير زحمة ردود | <img src="images/features/06-memory.png" width="100%"><br>**ذاكرة الاجتماعات**<br>كل ميتنج يعلّم اللي بعده، محليًا على جهازك |
| <img src="images/features/07-closing.png" width="100%"><br>**خلّصنا الميتنج**<br>خاتمة محترمة وخلاصة وإيميل متابعة | <img src="images/features/08-privacy.png" width="100%"><br>**خصوصية وتحكم**<br>مفتاحك على جهازك وزر إيقاف إرسال فوري |

### كل ميزة بالتفصيل

<details>
<summary><b>1) قال ← يعني ← رد</b></summary>

قلب الأداة. الكابشن الإنجليزي بيتقرأ لحظة بلحظة ويتحول لثلاث حاجات بس:
**قال** ايه بالنص، **يعني** ايه بالمصري، ولو سألك سؤال، **رد** جاهز
بإنجليزي بسيط (12 كلمة أو أقل في الجملة) مع معنى الرد ونطقه بحروف عربي
«قولها». كلامك انت ما بيترجمش، والرد ما بيختفيش وانت بتتكلم.

</details>

<details>
<summary><b>2) عايز أسأل</b></summary>

عايز تسأل عن المرتب أو الريموت أو الخطوة الجاية ومش عارف تصيغها؟
اكتب سؤالك بالمصري، وخده إنجليزي قصير بصياغتين: واحدة مباشرة وواحدة
أهدى، مع النطق بالعربي. في كمان أسئلة جاهزة بضغطة واحدة:
المرتب كام؟ ريموت ولا هجين؟ الخطوة الجاية ايه؟

</details>

<details>
<summary><b>3) أكتب ردي</b></summary>

عندك فكرة رد في دماغك بس الإنجليزي واقف؟ اكتبها بالمصري زي ما هي،
والأداة تصيغها إنجليزي بسيط من غير ما تغيّر معناك أو تزود التزامات
انت ما قلتهاش. ردك بيظهر كاختيار تالت جنب الاقتراحات.

</details>

<details>
<summary><b>4) إنقاذ يدوي</b></summary>

توهت خالص؟ زر إنقاذ فيه جمل جاهزة: «معلش ممكن تعيد؟»، «اديني لحظة
أفكر»، وغيرها، كل واحدة بالإنجليزي والنطق.

> **قاعدة اتعلمناها بالطريقة الصعبة:** الزر ما بيفتحش لوحده أبدًا.
> انت اللي تفتحه وتقفله.

</details>

<details>
<summary><b>5) وضع العرض</b></summary>

في ميتنج جماعي وحد بيشرح وانت بتسمع بس؟ الأداة بتفهم إن ده عرض،
فتترجم بس من غير ما تقترح ردود أو تزحم عينك بأسئلة مش موجهة ليك.
لما ييجي دورك وتتكلم، بترجع لوضعها الطبيعي لوحدها.

</details>

<details>
<summary><b>6) ذاكرة الاجتماعات</b></summary>

بعد كل ميتنج، بتتحفظ خلاصة محلية على جهازك: أسئلة اتسألت والرد اللي
نفع، نقاط توهت فيها، أسماء، أرقام وخطوات جاية بتواريخ. في الميتنج
اللي بعده، لو اتسألت نفس السؤال، الأداة تنبهك: «سألوك ده قبل كده».
الذاكرة محلية وتقدر تمسحها من الإعدادات في أي وقت.

</details>

<details>
<summary><b>7) خلّصنا الميتنج</b></summary>

دوسة واحدة في الآخر: جمل ختام محترمة بالإنجليزي والنطق، خلاصة اللي
اتقال والخطوات الجاية، ومسودة إيميل متابعة مبنية على اللي حصل فعلًا
في الميتنج، مش كلام عام.

</details>

<details>
<summary><b>8) خصوصية وتحكم كامل</b></summary>

مفتاح Gemini بتاعك انت ومحفوظ على جهازك بس. زر «إيقاف الإرسال»
بيوقف أي إرسال فورًا. الأداة ما بتسجلش صوت وما بتدخلش الميتنج كضيف؛
بتقرأ الكابشن اللي Meet بيعرضه أصلًا.

</details>

---

## التثبيت

1. [نزّل الإضافة ZIP](https://github.com/Ka2410/meeting-copilot/archive/refs/heads/main.zip) وفك ضغطها في فولدر ثابت.
2. افتح `chrome://extensions` في كروم.
3. فعّل **Developer mode** (وضع المطوّر) من فوق على اليمين.
4. دوس **Load unpacked** واختار فولدر الإضافة (اللي فيه `manifest.json`).
5. افتح Google Meet، شغّل الكابشن الإنجليزي (**CC**)، وافتح لوحة الإضافة من الشريط الجانبي.

> [!TIP]
> أول مرة: افتح إعدادات الإضافة، حط مفتاح Gemini، ودوس اختبار المفتاح
> قبل الميتنج مش أثناءه.

---

## مفتاح Gemini وسياق الميتنج

- الإضافة بتشتغل بمفتاح Gemini **بتاعك انت**. هات مفتاح من [Google AI Studio](https://aistudio.google.com/apikey) وحطه في إعدادات الإضافة.
- المفتاح بيتحفظ محليًا على جهازك بس (`chrome.storage.local`)، ومش بيتبعت لأي مكان غير Google.
- في الإعدادات حقل **سياق الميتنج**: اكتب فيه انت مين وخبرتك والشركة/الدور، عشان الردود المقترحة تبقى على مقاسك.

مثال لسياق الميتنج:

```text
أنا سارة، مطوّرة فرونت إند خبرة سنتين React.
دي مقابلة لدور ريموت في شركة X.
```

---

## الخصوصية

> [!WARNING]
> نص الكابشن بيتبعت لـ Google (Gemini) عشان الترجمة والردود.
> **ما تستخدمش الإضافة في ميتنج سري.**

- زر «إيقاف الإرسال» بيوقف أي إرسال فورًا.
- ذاكرة الاجتماعات محلية على جهازك، وملخص صغير منها بيتبعت مع طلبات الترجمة عشان الردود تبقى أذكى — وتقدر تمسحها من الإعدادات في أي وقت.
- الإضافة مش بتسجل صوت ومش بتدخل الميتنج كضيف؛ بتقرأ الكابشن اللي Meet بيعرضه أصلًا.

---

## الحالة بصراحة

الأداة دي ما اتولدتش حلوة كده. اتبنت واتطورت من ميتنجات حقيقية:
كل مرة أتزنق فيها، أرجع أصلحها. مرة الكابشن يتلخبط، مرة كلامي أنا يترجم،
مرة الرد يختفي وأنا بتكلم. كل زنقة بقت نسخة أذكى، لحد النسخة **26**
و**132 اختبار ناجح**.

ولسه بتتطور. كابشن Google Meet بيتغير من وقت للتاني، فممكن قراءة الكابشن
تتأثر لو جوجل غيّرت شكل الصفحة. هي مساعد فهم ورد، مش بديل إنك تتكلم بنفسك.

> **أهم حاجة فهمتها وأنا ببنيها:**
> الأداة الشاطرة مش اللي تزحم عينك بمعلومات.
> الأداة الشاطرة اللي تقولك الحاجة الصح في اللحظة الصح، وتسكت بعدها.

---

## أسئلة شائعة

<details>
<summary><b>هل الأداة بتسجل الميتنج؟</b></summary>

لا. مفيش تسجيل صوت ومفيش ضيف بيدخل الميتنج. الأداة بتقرأ الكابشن
اللي Google Meet بيعرضه أصلًا على شاشتك.

</details>

<details>
<summary><b>هل لازم مفتاح Gemini؟</b></summary>

أيوه، مفتاحك انت من Google AI Studio. بيتحفظ على جهازك بس.

</details>

<details>
<summary><b>هل تنفع في ميتنج سري؟</b></summary>

لا. نص الكابشن بيتبعت لجوجل للترجمة، فبلاش ميتنجات سرية.

</details>

<details>
<summary><b>وقعت في مشكلة، أعمل ايه؟</b></summary>

افتح [Issue](https://github.com/Ka2410/meeting-copilot/issues) وقولي
حصل ايه بالظبط. كل زنقة حقيقية هي النسخة الجاية.

</details>

---

## ساعدها تكبر ⭐

لو الأداة أنقذتك في ميتنج، دوس **Star** ⭐ على المستودع.
ولو وقعت في زنقة جديدة، افتح [Issue](https://github.com/Ka2410/meeting-copilot/issues)
وقولي حصل ايه — كل زنقة حقيقية هي النسخة الجاية.

---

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

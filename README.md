<div align="center">

<img src="images/cover.png" alt="Meeting Copilot — مساعد الميتنج" width="100%">

# Meeting Copilot — مساعد الميتنج

**أنا فاشل في الإنجليزي. بس فاجر في حل المشاكل.**

إضافة كروم بتقعد جنبك في Google Meet زي الصاحب الجدع اللي بيهمس في ودنك:
هو قال ايه، يعني ايه بالمصري، وترد تقول ايه بإنجليزي بسيط تقدر تقوله فعلًا.

[![Version](https://img.shields.io/badge/version-0.26.0-blue)](manifest.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Tests](https://img.shields.io/badge/tests-132%20passing-brightgreen)](#)

[**⬇️ نزّل الإضافة**](https://github.com/Ka2410/meeting-copilot/archive/refs/heads/main.zip) ·
[التثبيت](#التثبيت) ·
[الخصوصية](#الخصوصية) ·
[English](#english)

</div>

---

دخلت ميتنج إنجليزي والراجل بيكلم بسرعة الصاروخ. أنا لسه بترجم أول جملة،
وهو وصل للسؤال التالت. وشي بيقول «أنا فاهم كل حاجة» 😌 ودماغي بتقول
«احنا فين أصلًا؟» 🤯 فبدل ما أكمل تمثيل، بنيت حل.

## المميزات

|  |  |
|---|---|
| <img src="images/features/01-said-meaning-reply.png" width="100%"><br>**قال ← يعني ← رد**<br>ترجمة مصري فورية ورد إنجليزي بسيط مع النطق «قولها» | <img src="images/features/02-ask.png" width="100%"><br>**عايز أسأل**<br>اكتب سؤالك بالمصري وخده إنجليزي بصياغتين |
| <img src="images/features/03-write-reply.png" width="100%"><br>**أكتب ردي**<br>فكرة ردك بالمصري تتصاغ إنجليزي من غير ما يتغير معناك | <img src="images/features/04-rescue.png" width="100%"><br>**إنقاذ يدوي**<br>جمل جاهزة لما تتوه، والزر ما بيفتحش لوحده أبدًا |
| <img src="images/features/05-presentation.png" width="100%"><br>**وضع العرض**<br>حد بيشرح؟ ترجمة بس من غير زحمة ردود | <img src="images/features/06-memory.png" width="100%"><br>**ذاكرة الاجتماعات**<br>كل ميتنج يعلّم اللي بعده، محليًا على جهازك |
| <img src="images/features/07-closing.png" width="100%"><br>**خلّصنا الميتنج**<br>خاتمة محترمة وخلاصة وإيميل متابعة | <img src="images/features/08-privacy.png" width="100%"><br>**خصوصية وتحكم**<br>مفتاحك على جهازك وزر إيقاف إرسال فوري |

<div align="center">
<img src="images/sidepanel.png" alt="لوحة مساعد الميتنج" width="360">
</div>

## التثبيت

1. [نزّل الإضافة ZIP](https://github.com/Ka2410/meeting-copilot/archive/refs/heads/main.zip) وفك ضغطها في فولدر ثابت.
2. افتح `chrome://extensions` وفعّل **Developer mode**.
3. دوس **Load unpacked** واختار فولدر الإضافة (اللي فيه `manifest.json`).
4. في إعدادات الإضافة حط مفتاح Gemini بتاعك من [Google AI Studio](https://aistudio.google.com/apikey)، واكتب **سياق الميتنج**: انت مين وخبرتك والشركة/الدور، عشان الردود تبقى على مقاسك.
5. افتح Google Meet، شغّل الكابشن الإنجليزي (**CC**)، وافتح لوحة الإضافة.

## الخصوصية

> [!WARNING]
> نص الكابشن بيتبعت لـ Google (Gemini) عشان الترجمة والردود.
> **ما تستخدمش الإضافة في ميتنج سري.**

مفتاحك محفوظ على جهازك بس، وزر «إيقاف الإرسال» بيوقف كل حاجة فورًا.
مفيش تسجيل صوت ومفيش ضيف بيدخل الميتنج؛ الأداة بتقرأ الكابشن اللي
Meet بيعرضه أصلًا. ذاكرة الاجتماعات محلية وتقدر تمسحها في أي وقت.

## الحالة بصراحة

اتبنت من ميتنجات حقيقية: كل زنقة بقت نسخة أذكى، لحد النسخة **26**
و**132 اختبار ناجح**، ولسه بتتطور. كابشن Meet بيتغير من وقت للتاني،
فممكن القراءة تتأثر لو جوجل غيّرت شكل الصفحة. هي مساعد فهم ورد،
مش بديل إنك تتكلم بنفسك.

> الأداة الشاطرة مش اللي تزحم عينك بمعلومات.
> الأداة الشاطرة اللي تقولك الحاجة الصح في اللحظة الصح، وتسكت بعدها.

لو أنقذتك في ميتنج دوس **Star** ⭐، ولو وقعت في زنقة افتح
[Issue](https://github.com/Ka2410/meeting-copilot/issues) — كل زنقة
حقيقية هي النسخة الجاية.

**Karam Rabie** — Full-Stack Developer من مصر ·
[Portfolio](https://ka2410.github.io/Karam_Portfolio/) ·
[LinkedIn](https://www.linkedin.com/in/karam-rabie/) ·
[@ka__2410](https://x.com/ka__2410) ·
رخصة [MIT](LICENSE)

---

## English

A Chrome extension that sits beside you in Google Meet and whispers:
what they said, what it means in Egyptian Arabic, and a short simple
English reply you can actually say — with Arabic-letter pronunciation.

**Install:** [download the ZIP](https://github.com/Ka2410/meeting-copilot/archive/refs/heads/main.zip),
unzip, open `chrome://extensions`, enable Developer mode, **Load
unpacked**, add your own Gemini key in settings, turn on English
captions (CC) in Meet, and open the side panel.

**Privacy:** caption text is sent to Google (Gemini) — do not use in
confidential meetings. No audio recording; it only reads captions
Meet already shows. **License:** MIT.

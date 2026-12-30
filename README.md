# Meeting Copilot — مساعد الميتنج

إضافة كروم بتقعد جنبك في Google Meet زي الصاحب الجدع اللي بيهمس في ودنك:
هو قال ايه، يعني ايه بالمصري، وترد تقول ايه بإنجليزي بسيط تقدر تقوله فعلًا.

## بتعمل ايه؟

- **قال → يعني → رد:** بتقرأ كابشن Google Meet الإنجليزي لحظة بلحظة، تترجمه عربي مصري، ولو الطرف التاني سألك سؤال تقترح ردين قصيرين بإنجليزي بسيط (12 كلمة أو أقل في الجملة) مع معنى كل رد ونطقه بحروف عربي «قولها».
- **عايز أسأل:** اكتب سؤالك بالمصري، وهي تصيغهولك إنجليزي قصير بصياغتين (مباشرة وأهدى) مع النطق.
- **أكتب ردي:** اكتب فكرة ردك بالمصري، وهي تصيغها إنجليزي بسيط من غير ما تغيّر معناك.
- **إنقاذ يدوي:** زر إنقاذ بجمل جاهزة لما تتوه — ما بيفتحش لوحده أبدًا، انت اللي تفتحه وتقفله.
- **ذاكرة اجتماعات محلية:** بعد ما تخلّص الميتنج وتدوس «خلّصنا»، بتتحفظ خلاصة محلية على جهازك (أسئلة اتسألت، نقاط توهت فيها، خطوات جاية) وبتساعدك في الميتنج اللي بعده. تقدر تمسحها من الإعدادات في أي وقت.
- **وضع العرض (Presentation):** لو حد بيشرح وانت بتسمع بس، بتترجم بس من غير ما تزحمك بردود.

## التثبيت

1. نزّل ملف `meeting-copilot-public.zip` وفك ضغطه في فولدر ثابت.
2. افتح `chrome://extensions` في كروم.
3. فعّل **Developer mode** (وضع المطوّر) من فوق على اليمين.
4. دوس **Load unpacked** واختار الفولدر اللي فكيت فيه الضغط.
5. افتح Google Meet، شغّل الكابشن الإنجليزي (CC)، وافتح لوحة الإضافة من الشريط الجانبي.

## مفتاح Gemini

- الإضافة بتشتغل بمفتاح Gemini **بتاعك انت**. هات مفتاح من Google AI Studio وحطه في إعدادات الإضافة.
- المفتاح بيتحفظ محليًا على جهازك بس (`chrome.storage.local`)، ومش بيتبعت لأي مكان غير Google.
- في الإعدادات كمان حقل **سياق الميتنج**: اكتب فيه انت مين وخبرتك والشركة/الدور، عشان الردود المقترحة تبقى على مقاسك. مثال:
  `أنا سارة، مطوّرة فرونت إند خبرة سنتين React. دي مقابلة لدور ريموت في شركة X.`

## الخصوصية — اقرأ دي

- نص الكابشن بيتبعت لـ Google (Gemini) عشان الترجمة والردود. **ما تستخدمش الإضافة في ميتنج سري.**
- في زر «إيقاف الإرسال» بيوقف أي إرسال فورًا.
- ذاكرة الاجتماعات محلية على جهازك، وملخص صغير منها بيتبعت مع طلبات الترجمة عشان الردود تبقى أذكى — تقدر تمسح الذاكرة من الإعدادات.
- الإضافة مش بتسجل صوت ومش بتدخل الميتنج كضيف؛ بتقرأ الكابشن اللي Meet بيعرضه أصلًا.

## الحالة بصراحة

الأداة دي اتبنت واتطورت من ميتنجات حقيقية، وكل مشكلة ظهرت فيها بقت تعديل في النسخة اللي بعدها — ولسه بتتطور. كابشن Google Meet بيتغير من وقت للتاني، فممكن قراءة الكابشن تتأثر لو جوجل غيّرت شكل الصفحة. هي مساعد فهم ورد، مش بديل إنك تتكلم بنفسك.

## الرخصة

MIT — استخدمها وعدّلها وشاركها بحرية.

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

**Install:** download and unzip, open `chrome://extensions`, enable
Developer mode, click **Load unpacked**, pick the folder. In Google
Meet, turn on English captions (CC) and open the side panel.

**Gemini key:** bring your own key from Google AI Studio; it is stored
locally on your device only. Write who you are and what the meeting is
in the «سياق الميتنج» settings field so suggested replies fit you.

**Privacy:** caption text is sent to Google (Gemini) for translation —
do not use it in confidential meetings. A stop-sending toggle halts
all sending instantly. Meeting memory stays local and can be cleared
in settings. No audio recording; it only reads captions Meet already
shows.

**Honest status:** built and iterated from real meetings, still
evolving. Google Meet's caption DOM can change and may affect capture.

**License:** MIT.

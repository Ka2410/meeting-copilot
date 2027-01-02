# Contributing — المساهمة

Thanks for helping Meeting Copilot get better in real meetings.
شكرًا إنك بتساعد «مساعد الميتنج» يبقى أحسن في ميتنجات حقيقية.

## Run it locally — جرّبها عندك

1. Clone this repository, or download it as a ZIP and unzip it.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the folder that contains `manifest.json`.
4. Add your own Gemini key in the extension settings. Never commit a key, token, or personal meeting context to this repository.
5. Open Google Meet, turn on English captions (CC), and open the side panel.

## Before you open a pull request — قبل ما تفتح PR

- Keep the change focused on one problem you actually hit in a meeting.
- Describe what happened, what you expected, and how you tested the fix in a real or test Meet call.
- Do not include caption text from a confidential meeting in issues, commits, or screenshots.
- Caption text is sent to Google (Gemini) for translation and replies, so never test with a confidential meeting.

## Reporting a problem — لو وقعت في زنقة

Open an issue with your Chrome version, the extension version from `manifest.json`, and the exact moment the panel behaved wrongly. A real stuck moment is the next version.

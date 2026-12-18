# Chinese chat buddy (聊聊)

A Mandarin conversation companion. The page lives in `public/`, and the AI backend is one Vercel function, `api/chat.js`, which calls the Claude API with your key. Speech uses the phone or browser's built-in Mandarin voice and Mandarin speech recognition.

## Deploy to Vercel (about 5 minutes)

1. **Get an API key.** Go to https://console.anthropic.com, add a payment method or credits, and create an API key. (A Claude Pro/Max subscription doesn't cover API usage. The API is billed separately, per use.)
2. **Deploy the folder.**
   - Easiest: run `npx vercel` inside this folder and accept the defaults. Or
   - Push the folder to a GitHub repo, then on vercel.com choose **Add New → Project** and import it. No build settings are needed.
3. **Add environment variables** in Vercel → your project → **Settings → Environment Variables**:
   - `ANTHROPIC_API_KEY`: your key (required)
   - `APP_PASSCODE`: any word, e.g. `nihao2026`. Your wife types it once, and it keeps strangers from spending your credits. (Recommended.)
   - `MODEL`: optional. The default is `claude-sonnet-5-5`. Set `claude-haiku-5-5` for cheaper, simpler replies.
4. **Redeploy** (Deployments → ⋯ → Redeploy) so the variables take effect.
5. Send her the URL. On iPhone: Safari → Share → **Add to Home Screen**, and it opens like an app.

## Cost

Each message is one Claude call with a few thousand tokens. On Sonnet that's roughly half a cent to a cent per message, so a daily 20-minute chat is a few dollars a month. Set a monthly spend limit in the Anthropic console to be safe.

## Notes

- Progress (level, notes, current chat) is saved in her browser on that device.
- The mic uses the browser's speech recognition set to Mandarin (Chrome, Edge, Safari on iPhone/Mac). Firefox has none, so the mic button hides there.
- The voice comes from the device. iPhones and Macs have good Mandarin voices built in. For a nicer one on iPhone: Settings → Accessibility → Spoken Content → Voices → Chinese → download an "Enhanced" voice.

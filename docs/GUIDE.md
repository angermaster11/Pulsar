# Pulsar

Study notes and a record of every day you worked on them. One user. Next.js and Supabase, both on the free tier.

## Set up (once)

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste all of `supabase/migrations/0001_pulsar.sql`, and run it. Then do the same with `0002_account.sql`, `0003_cover_presets.sql`, `0004_ai_keys.sql`, `0005_pdfs.sql`, `0006_documents.sql`, `0007_agent.sql`, `0008_assistant_tasks.sql`, `0009_one_confirmed_account.sql` and `0010_lessons.sql`, in that order.
3. Copy `.env.example` to `.env` and fill in the project URL and the publishable key. For the agent on Home, also add a Groq key (free, no card, [console.groq.com](https://console.groq.com)) and a Deepgram key ([console.deepgram.com](https://console.deepgram.com), comes with free credit).
4. Start the app, press **Get started**, then **Create your account**. Supabase emails you a confirmation link; open it in the same browser. To skip the email, turn off **Confirm email** under **Authentication > Sign In / Providers > Email** first.

Only the first account can be created. The database refuses any other sign-up. If you put the app online, set its address under **Authentication > URL Configuration** so the email link opens there.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Test each step

| Step | Try this |
| --- | --- |
| Landing and login | Open `/`, press **Get started**, create your account, fill in your details, log out and log in again. Close the browser and come back: you are still logged in. Opening `/app/notes` while logged out sends you to the login page. |
| Profile | Press the person icon at the top right to see and edit your details. |
| Main screen | Switch between **Home**, **Notes** and **Memory**. Log out from **Settings**, the person icon at the top right. |
| Notes | Make a folder, a folder inside it, and a note. Type `/` in the note. Add a cover and an icon. Reload: everything is still there. |
| Writing spaces | Press the pencil icon above the folders, or **New writing space** in a folder's menu, and write. Press the icon next to the title to choose another. Circle something with the lasso, then drag it, copy it or delete it. Draw a shape and pull its handles. Write to the bottom: the page goes on. Press **F** or the last button for full screen. Reload, or open it on your phone: everything is there. |
| Voice notes | In a note type `/voice`, or press **Voice note** above the title, and talk. **Save** puts a player into the note. `/audio` adds a sound file you already have. |
| PDF and PowerPoint | Press the upload icon above the folders, or **Upload PDF or PPT** in a folder's menu. Click a file to read it, and turn pages with the ← and → keys; drag it to move it. In a note, type `/pdf` or `/ppt`. |
| Robot outfit | In **Settings > Robot outfit**, pick clothes. Open **Home**: the robot wears them. The choice is kept in that browser. |
| Agent | On **Home**, press the microphone or Space and ask in Hindi, English or a mix: "Hey Pulsar, aaj maine kya kya padha?" Stop talking and it answers aloud, then listens again. The robot listens, thinks and speaks along with you. Tap or press Space to interrupt. Tell it something about you, press **New chat**, and ask about it. |
| Teach mode | On **Home**, type `/teach wavelength`, or say "teach mode on karo" or "mujhe wavelength samjhao". Watch a scene, then try **Pause** (Space), **Replay scene** and **Next scene** (→). Answer a question wrongly: it explains again with another example. At the end say "haan": the summary is in your notes, and **Memory** lists it under **Topics studied**. |
| Daily memory | Open **Memory**. Today lists the notes you created or edited and the images and files you added. |

API tests, with the app running:

```bash
postman collection run "postman/collections/Pulsar API" \
  -e postman/environments/local.environment.yaml \
  --env-var "email=YOU" --env-var "password=YOUR_PASSWORD"
```

They create and delete their own folder and note, which stay listed as deleted in that day's memory.

## The agent

Home is a LangGraph agent on `openai/gpt-oss-120b` at Groq. For every message it decides itself whether to search your notes and files, read one further, look at what you did on some days, or look in its memory.

- **Context.** Each request carries only your profile, the date, the six memories that fit best, a summary of the talk, and the last few messages.
- **Short-term memory** is the current talk. It clears after 30 minutes without a message, or with **New chat**.
- **Long-term memory** stays: exact facts (an exam date), lasting facts (what you find hard), and a summary of each talk. After every third exchange, when you say "yaad rakhna", and when a talk ends, `openai/gpt-oss-20b` picks what to keep. A fact is kept only when its words are found in what you said, and passwords and keys are never kept. Say "ye bhool jao" to remove one.
- **Search** uses meaning and words. Notes and files are split into parts and given vectors by a small model that runs inside Pulsar, so this costs nothing. It is downloaded once, about 130 MB, to `.models`. New and changed notes are read when you open Home or ask something. Scanned PDFs and old `.ppt` files have no text to read.
- **Voice** is Deepgram: Nova-3 multilingual listens and Rahul (`flux-rahul-hi`) speaks. The agent writes Hindi in Devanagari and English in Latin letters so that both are pronounced right; the screen shows it in Latin letters. The microphone is on only after you press it.
- **Limits.** Groq's free tier allows 10 requests a minute and 100 a day for each model. One question takes one to three. When the large model is used up, the small one answers. Deepgram uses up its credit by minutes heard and characters spoken; turn the voice off next to the text field to save it.

## Teach mode

`/teach`, "teach mode on karo" and "mujhe … samjhao" on Home open the blackboard; so does the **Teach** tab. "Mujhe mere notes se … samjhao" stays in the chat, which can read your notes.

- **The plan.** Kimi K3 at Fireworks plans five scenes and sends each one as soon as it is written, so the first begins while the rest is still being planned: each with what to say, what to draw during each sentence, and a question after scenes 2 and 5. It only names shapes and places. The browser draws them.
- **Another model.** Set `FIREWORKS_MODEL` in `.env`. Without `FIREWORKS_API_KEY`, or when Fireworks fails, Groq's `gpt-oss-120b` teaches. It is less careful.
- **Voice.** The same as on Home. Each drawing starts when its sentence is heard. If Deepgram fails, the lesson goes on in writing.
- **Answers** are checked by the same model. A wrong one adds a scene with another example, and the question comes again.
- **Saving** makes a note at the top level with the key points and the questions, and a memory, so that "aaj maine kya padha?" knows about it. - **History.** Every lesson is kept with its scenes, and listed on the empty board: press **All lessons**. Opening one shows what it taught and plays it from any scene. That asks no language model, only the voice. It goes on where you stopped. Lessons need `0010_lessons.sql`; without it teach mode works, but forgets.
- **What you know already.** A new lesson gets the topics of your last 12 lessons, and of the last 4 also what they taught and which questions you got wrong. So it builds on them, and "aur batao" goes on from the last one.
- What it teaches comes from the model and not from your notes, so check what matters.

## Connect an AI assistant

Pulsar is an MCP server at `/api/mcp` (streamable HTTP). An assistant can list, search and read notes, read daily memory, create folders and notes, add to a note, replace a note's text, add and read PDF and PowerPoint files, and add voice notes (sound files) to a note. It cannot delete anything.

Files do not travel through MCP itself. The assistant asks for an upload address, sends the file there with an HTTP PUT, and then files it in a folder or note. That needs an assistant that can send HTTP requests, for example from a code tool.

1. Assistants that run in the cloud, such as Meta's Muse, cannot reach `localhost`. Put Pulsar online first: run `npx vercel`, add the variables from `.env` to the Vercel project, then run `npx vercel --prod`. Set the new address as **Site URL** under **Authentication > URL Configuration** in Supabase.
2. On the online copy, open **Settings > Muse and AI assistants**, and create a key. Copy it; it is shown once. For another assistant than Muse, use **Keys and other assistants** there.
3. Give the assistant the server address and the key. The key goes in the header `Authorization: Bearer <key>`.

Revoke a key in the same place to cut the assistant off at once.

### Give work to Muse by voice

Say to Pulsar "Muse ko bolo iska ek PDF bana de", "Muse se pucho aaj kitne tasks hain" or "Muse ko bolo kal 8 baje reminder de". Pulsar hands the task over and tells you the answer when it comes. A PDF lands in your files.

Nobody can call Muse from outside, so tasks wait in `assistant_tasks` until Muse looks. To make it look:

1. Run `supabase/migrations/0008_assistant_tasks.sql` if you have not yet, and put Pulsar online (see step 1 above).
2. Follow the three steps in **Settings > Muse and AI assistants**: create a key, copy the message, send it to Muse. It sets up a script that asks `/api/mcp/tasks` every minute and wakes Muse only when there is work.

Press **Waiting for Muse** on Home to see where each task is, whether Muse is looking, and to cancel one.

An answer takes a few minutes and is told while Home is open, or the next time you open it. Muse's hooks are not in Meta's documentation, so they may change. Without them, a recurring task in Muse does the same with a longer wait.

## On your phone

`mobile` holds an Android app made with Capacitor. It opens the Pulsar that runs on Vercel, so what you change on the site is in the app at once. Only changes in `mobile` need a new APK.

1. Put Pulsar online first (see above).
2. Send `mobile/pulsar.apk` to your phone, open it there, and allow the installation. It needs Android 10 or newer.
3. Type the address of your Pulsar once, such as `my-pulsar.vercel.app`, and log in. Use the production address: Vercel puts preview addresses behind its own login, where Muse cannot get in either. The app checks this for you.

Muse talks to the Pulsar on Vercel and never to your phone, so it works on your tasks while the phone is off. The key and the setup message can also be made in the app, under **Settings > Muse and AI assistants**.

While the app is closed, the phone looks for answers from Muse and notifies you: every few minutes for about half an hour after you leave the app with a task open. After that, Android decides when, usually 15 to 45 minutes apart, and less often when the phone lies unused. If answers come late, set the battery use of Pulsar to **Unrestricted** in the phone's settings.

To make the APK again (needs the Android SDK, Java 21 and Node 24):

```bash
cd mobile
npm install
npm run apk
```

It is signed with the key in `~/.android/debug.keystore` of this computer. An update installs over the old app only when it has the same key, so keep that file.

## Good to know

- Supabase pauses free projects after about a week without use. Your data is kept; press **Resume** in the dashboard.
- Free projects have no automatic backups.
- Images can be up to 10 MB each and PDF and PowerPoint files up to 50 MB. The free tier holds 1 GB in total.
- Voice notes need `0012_voice_notes.sql`. They can be up to 2 hours long, about 14 MB an hour. They are not turned into text, so search and the agent know only their names.
- Writing spaces need `0011_writing.sql`. Without it everything else works.
- In a writing space a finger writes until you use a pen for the first time. After that a finger moves the page and two fingers zoom, so that your hand can rest on the screen. The finger button changes this. The eraser takes away whole strokes.
- Handwriting is not turned into text, so search and the agent find a writing space by its title only.
- PDF and `.pptx` files are made smaller on upload: pictures are scaled to at most 2000 pixels and saved as JPEG. The original is not kept. Old `.ppt` files, locked or signed files, and files that would not get at least 10% smaller are stored as they are.
- Slides can look slightly different from PowerPoint, mostly when a font is missing on the computer. Animations do not play, and old `.ppt` files can only be downloaded.
- A file deleted from its folder stays in storage while a note still links to it.
- Add a tab: one line in `TABS` in `components/top-bar.tsx`, and a folder under `app/app`.

## Where things are

| Path | What |
| --- | --- |
| `app/api` | API routes. The contract is `postman/specs/pulsar.openapi.yaml`. |
| `lib/agent` | The agent: `graph.ts` (the LangGraph loop), `prompt.ts`, `library-tools.ts` (looking things up), `muse-tools.ts` (work for Muse), `memory.ts`, `library.ts` with `extract.ts` and `embed.ts` (reading notes and files for search), `models.ts` |
| `components/agent.tsx`, `agent-talk.tsx`, `lib/ask-agent.ts`, `lib/voice.ts`, `lib/deepgram.ts` | Home, the conversation, the microphone and speaker, and speech in and out |
| `components/companion.tsx`, `companion-drawing.ts` | The robot on Home, moved by the sound of the voice, and its pose, colour and face for each state |
| `components/teach.tsx`, `board.tsx`, `lib/lesson.ts`, `lib/board-layout.ts` | Teach mode: running a lesson, the chalk shapes, what a lesson is made of and which words open it, and where the words on the board go |
| `lib/agent/teacher.ts`, `fireworks.ts`, `app/api/teach` | Planning a lesson and checking answers |
| `components/file-tree` | The folders at the side: the tree, its menu and its dialogs |
| `components/outfits.ts`, `outfit-picker.tsx` | What the robot can wear, and choosing it in Settings. A new outfit is one entry in `OUTFITS`. |
| `lib/hinglish.ts` | Shows Devanagari in Latin letters |
| `lib/note-saver.ts` | Auto-save: queue, retry, and protection against an old tab overwriting newer text |
| `lib/voice-note.ts`, `components/voice-bar.tsx`, `voice-player.ts` | Voice notes: recording and saving, the bar while it records, and the player in a note |
| `components/ink-page.tsx`, `lib/ink` | Writing spaces: `ink-board.ts` (pen, tools and drawing), `items.ts` (the shape of strokes, and what touches what), `ink-saver.ts` (saves only the strokes that changed) |
| `components/editor.tsx`, `slash-commands.tsx` | The editor and its commands |
| `components/pdf-viewer.tsx`, `ppt-viewer.tsx` | The readers, built on PDF.js and pptx-renderer. Files are drawn in the browser. `npm install` copies its assets to `public/pdfjs`. |
| `lib/register-file.ts`, `lib/compress.ts` | Recording an upload and making it smaller, for the app and for AI assistants |
| `lib/assistant.ts`, `app/api/mcp/tasks`, `app/api/agent/inbox` | Tasks for Muse: whether there are any, and the answers |
| `lib/mcp`, `lib/markdown.ts` | Tools for AI assistants, and the Markdown they read and write |
| `mobile` | The Android app: `www/index.html` asks for the address, `MainActivity` opens it, `NewsWorker` looks for answers from Muse, and `PulsarPlugin` with `lib/phone.ts` does downloads and permissions |
| `lib/security-headers.ts` | What the browser may load and who may show Pulsar in a frame. A new outside service has to be added here. |
| `supabase/migrations` | Tables, daily memory triggers, access rules, storage bucket |

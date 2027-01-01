<p align="center">
  <img src="docs/images/banner.webp" alt="Pulsar: pick up where you left off. A small robot floats in front of a spinning star." width="100%">
</p>

<p align="center">
  <a href="https://nextjs.org"><img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-0b0d12?style=flat-square&logo=nextdotjs&logoColor=white"></a>
  <a href="https://react.dev"><img alt="React 19" src="https://img.shields.io/badge/React-19-0b0d12?style=flat-square&logo=react&logoColor=a9d4ff"></a>
  <a href="https://supabase.com"><img alt="Supabase" src="https://img.shields.io/badge/Supabase-Postgres-0b0d12?style=flat-square&logo=supabase&logoColor=7ef0d0"></a>
  <a href="https://langchain-ai.github.io/langgraphjs/"><img alt="LangGraph" src="https://img.shields.io/badge/LangGraph-agent-0b0d12?style=flat-square&logo=langgraph&logoColor=c3b0ff"></a>
  <a href="https://capacitorjs.com"><img alt="Android app with Capacitor" src="https://img.shields.io/badge/Android-Capacitor-0b0d12?style=flat-square&logo=capacitor&logoColor=ffcf8f"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-0b0d12?style=flat-square"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#talk-to-your-notes">Voice agent</a> ·
  <a href="#connect-an-ai-assistant">AI assistants</a> ·
  <a href="#on-your-phone">Android app</a> ·
  <a href="docs/GUIDE.md">Full guide</a>
</p>

You stop studying for two weeks, and the thread is gone: which note, which topic, what came next. Pulsar keeps your notes, writes down what you worked on each day, and answers when you ask where you were.

It is a personal app: one copy, one account, your own database. It is built to run on free tiers.

## What it does

| Feature | What you get |
| --- | --- |
| **Notes** | A block editor with slash commands, highlighted code, covers and icons, and folders inside folders. Saves as you type. |
| **Voice notes** | Record inside a note and play it there. Goes on recording while you look at other notes. |
| **Writing spaces** | Pages for your pen: pressure, colors, shapes, lasso and eraser on a page that grows as you write. In the same folders as your notes. |
| **PDF and PowerPoint** | Upload, read and place them inside notes. Files are made smaller on the way in. |
| **Daily memory** | Every day lists the notes you wrote and changed and the files you added, without you doing anything. |
| **Voice agent** | Ask in Hindi, English or a mix. It searches your notes, files and days, and remembers what you tell it. |
| **Teach mode** | Type `/teach` or say "mujhe X samjhao". It explains on a blackboard that draws itself, scene by scene, and asks you questions. Every lesson is kept: play it again, or go on where you stopped. |
| **AI assistants** | A built-in MCP server lets assistants read and add to your notes. They cannot delete anything. |
| **Android app** | The same Pulsar on your phone, with a notification when an assistant finishes a task. |

<p align="center">
  <img src="docs/images/notes.webp" alt="A note with a highlighted code block and the slash menu open" width="100%">
</p>
<p align="center">
  <img src="docs/images/memory.webp" alt="Two days of daily memory, each listing notes created and edited" width="100%">
</p>

## Talk to your notes

<p align="center">
  <img src="docs/images/robot.webp" alt="The robot waiting, listening, thinking and speaking" width="100%">
</p>

Open **Home**, press Space and ask:

> *"Hey Pulsar, aaj maine kya kya padha?"*
>
> *"Yaad rakhna, mera graph theory ka exam 14 March ko hai."*
>
> *"Muse ko bolo iska ek PDF bana de."*

The robot listens, thinks and speaks along with you; press Space again to interrupt. You can also dress it, from a kurta to a cricket kit, in **Settings > Robot outfit**.

## Quick start

You need Node.js 22.13 or newer (24 is used here) and a free [Supabase](https://supabase.com) project. The voice agent also needs a [Groq](https://console.groq.com) key and a [Deepgram](https://console.deepgram.com) key.

**1. Get the code**

```bash
git clone https://github.com/angermaster11/Pulsar.git
cd Pulsar
npm install
cp .env.example .env
```

**2. Create the tables.** In the Supabase **SQL Editor**, run every file in [`supabase/migrations`](supabase/migrations), from `0001` to `0012`, in order.

**3. Fill in `.env`.** Remove the `#` in front of the two Supabase lines.

| Variable | Where to find it | Used for |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase > Project Settings > Data API | Everything |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase > Project Settings > API Keys | Everything |
| `GROQ_API_KEY` | Groq console > API Keys | The agent |
| `FIREWORKS_API_KEY` | Fireworks > API Keys | The teacher in teach mode. Without it Groq teaches |
| `DEEPGRAM_API_KEY` | Deepgram console > API Keys | Its ears and voice |

**4. Start it**

```bash
npm run dev
```

Open [localhost:3000](http://localhost:3000), press **Get started** and create your account. Only the first account can be created; the database refuses any other.

## How it fits together

```mermaid
flowchart LR
    Browser["Browser"] --> App["Pulsar<br/>Next.js, on Vercel or your computer"]
    Phone["Android app"] --> App
    Assistant["AI assistant<br/>such as Muse"] -->|"MCP, with a key"| App
    App --> Agent["Agent<br/>LangGraph, inside Pulsar"]
    App --> Supabase[("Supabase<br/>login, notes, files, memory")]
    App --> Deepgram["Deepgram<br/>speech in and out"]
    Agent --> Groq["Groq<br/>language model"]
    Agent --> Search["Search model<br/>inside Pulsar"]
```

Row level security in Postgres protects the data. An assistant needs a key that you create in Settings and can revoke at any time.

## Put it online

```bash
npx vercel          # first deploy
npx vercel --prod   # production
```

Add the variables from `.env` to the Vercel project before the production deploy. Then set your address as **Site URL** in Supabase, under **Authentication > URL Configuration**.

## Connect an AI assistant

Pulsar is an MCP server at `/api/mcp`. Once it is online:

1. Open **Settings > Muse and AI assistants** and create a key.
2. Give your assistant the address `https://YOUR-PULSAR/api/mcp` and the header `Authorization: Bearer YOUR_KEY`.

For Meta's Muse, that page also gives you a message to send it, so that it picks up the tasks you hand over by voice. See [the guide](docs/GUIDE.md#give-work-to-muse-by-voice).

## On your phone

The Android app opens the Pulsar you put online, so changes to the site show up in it without a new install. It needs Android 10 or newer. To build it, you need the Android SDK, Java 21 and Node.js 24:

```bash
cd mobile
npm install
npm run apk
```

Send `mobile/pulsar.apk` to your phone, install it, type your Pulsar address once and log in. [More in the guide](docs/GUIDE.md#on-your-phone).

## Project layout

```text
app/         Pages and API routes
components/  Editor, readers, the robot and the star
lib/         Data, voice, and the MCP server
lib/agent/   The LangGraph agent: tools, memory and search
mobile/      Android app
postman/     API contract and tests
supabase/    Database migrations
docs/        The guide
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Start for development |
| `npm run build` | Build for production |
| `npm start` | Run the production build |
| `npm run typecheck` | Check the types |

The [guide](docs/GUIDE.md) has the rest: a tour to try each feature, API tests, the limits of the free tiers, and how the agent works.

## License

[MIT](LICENSE)

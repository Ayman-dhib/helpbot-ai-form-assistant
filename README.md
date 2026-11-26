<div align="center">

# 🧠 HelpBot: AI Form Assistant

**A Chrome extension that understands complex web forms and fills them for you through a conversation**

![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Chrome Extension](https://img.shields.io/badge/Chrome_Extension_MV3-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)
![Gemini](https://img.shields.io/badge/Google_Gemini-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white)
![PHP](https://img.shields.io/badge/PHP-777BB4?style=for-the-badge&logo=php&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-4479A1?style=for-the-badge&logo=mysql&logoColor=white)

</div>

## Overview

HelpBot adds a chat assistant to business web apps. Instead of filling long forms by hand, the user describes what they want ("create a request for…") and HelpBot:

1. **scans the page** and builds a schema of the form: inputs, selects, dates, combo boxes, data grids, dual list boxes and popups;
2. **finds the right form** for the request using embeddings and similarity search;
3. **asks only for the missing fields**, using **Gemini** with context from similar past cases (**RAG**);
4. **fills and validates the form** in the page, including grids, popups and nested iframes.

A PHP backend proxies the LLM calls, authenticates each client with a token and tracks token usage and cost per client.

I built it during my AI developer internship.

## Features

- **Form understanding**: parses the page HTML into a structured schema (fields, labels, options, grids, popups)
- **Intent → form matching**: embeds form descriptions (Gemini embeddings) and picks the best match by cosine similarity
- **RAG over past cases**: saved cases are embedded and retrieved to guide the conversation and pre-fill values
- **Conversational filling**: asks for missing fields, handles corrections and validation errors
- **Deep automation**: grids (add or edit rows), dual list boxes, picker popups, iframes, page functions called in the page context
- **Background filling**: opens the target form in a hidden frame and fills it from the main page
- **Learning sessions**: records conversations to improve future answers
- **Multi-client billing**: per-client tokens, monthly limits and token cost tracking

## Architecture

```
Web app page ──► Content scripts (scanner → conversation → injector)
                     │                         ▲
                     │ chat + schema           │ fill values
                     ▼                         │
              PHP API (token auth, billing) ───┘
                 │            │             │
                 ▼            ▼             ▼
           Gemini LLM   Gemini embeddings   MySQL (forms, cases, usage)
                        + cosine similarity (RAG)
```

## Tech stack

| Layer | Technologies |
|---|---|
| Extension | JavaScript, Chrome Extension Manifest V3 (service worker, content scripts, `chrome.scripting`) |
| AI | Google Gemini (chat + embeddings), RAG with cosine similarity, prompt engineering |
| Back-end | PHP, MySQL |

## Getting started

**Back-end**
1. Create the database: `mysql < server/schema.sql`
2. Set your Gemini key as an environment variable: `HELPBOT_GEMINI_API_KEY=...`, and update the DB settings in `server/config.php`
3. Serve the `server/` folder with PHP

**Extension**
1. Set your server URL and client token in `config.js`, or later in the extension settings panel
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select this folder

## Project structure

```
manifest.json        extension manifest (MV3)
background.js        service worker: runs page functions across frames
page-bridge.js       bridge to the page's own JavaScript
core/scanner.js      parses forms into a schema
core/injector.js     chat UI and settings panel
bot/conversation.js  conversation engine, LLM calls, form filling
server/              PHP API: auth, chat proxy, embeddings, ingest, resolve, past cases, learning
ui/style.css         chat widget styles
```

---

Built by [Ayman Dhib](https://www.linkedin.com/in/ayman-dhib/)

# 🪐 Zack AI — Desktop AI Companion

> Your interactive AI assistant that lives on your desktop.

Zack AI is a Windows desktop application featuring an animated AI companion character
that roams your desktop, assists with tasks, and engages in intelligent conversations
powered by Google Gemini.

## ✨ Features

- **🪐 Interactive Character** — Zack, an animated planet companion that moves freely on your desktop
- **💬 AI Chat** — Powered by Google Gemini with streaming responses
- **🎤 Voice Support** — Talk to Zack and hear responses (TTS/STT)
- **📁 File Analysis** — Drag & drop PDFs, images, and documents for analysis
- **🤖 Agent Mode** — File management, web search, code execution, reminders
- **☁️ Cloud Sync** — Sync conversations across devices via Supabase
- **🌍 Multi-Language** — Arabic (RTL), English, Spanish
- **🎨 Space Theme** — Beautiful dark space-themed UI with glassmorphism

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) 20+
- [Git](https://git-scm.com/)

### Installation
```bash
# Clone the repository
git clone https://github.com/Dev-KAIDO/zack-ai.git
cd zack-ai

# Install dependencies
npm install

# Create environment file
cp .env.example .env
# Edit .env and add your Gemini API key

# Start development
npm run dev
```

### Build
```bash
# Build for production
npm run build

# Package as Windows installer
npm run package
```

## 🏗️ Architecture

```
Electron App
├── Main Process      → Window management, IPC, Agent engine, System tray
├── Main Window       → React UI (Chat, Settings, Auth)
├── Pet Overlay       → PixiJS character (Transparent, Always-on-top)
└── Cloud             → Supabase (Auth, Database, Storage, Realtime)
```

## 📁 Project Structure

```
src/
├── main/          # Electron main process
├── preload/       # Secure IPC bridges
├── renderer/      # React UI (main window)
├── pet/           # PixiJS character (pet overlay)
└── shared/        # Shared types and utilities
```

## 🛠️ Tech Stack

| Technology | Purpose |
|-----------|---------|
| Electron | Desktop framework |
| React 19 | UI framework |
| PixiJS v8 | Character animation |
| Gemini API | AI engine |
| Supabase | Backend (Auth + DB + Storage) |
| TypeScript | Type safety |
| Vite | Build tool |
| Tailwind CSS | Styling |

## 📝 License

MIT License — see [LICENSE](LICENSE) for details.


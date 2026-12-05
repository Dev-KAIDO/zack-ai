<div align="center">

<a href="#-طاقم-المجموعة-الشمسية">
  <img src="docs/assets/hero-banner.jpg" alt="Zack AI — رفيق الذكاء الاصطناعي التفاعلي لسطح مكتب ويندوز" width="100%" />
</a>

<br /><br />

<img src="docs/assets/typing-subtitle-ar.svg" alt="رفيق سطح مكتب ذكي ومحلي • ثنائي اللغة AR / EN • محرك Three.js ثلاثي الأبعاد • وكيل محمي" width="880" />

<br /><br />

<!-- محوّل اللغة -->
<p>
  <a href="README.ar.md"><img src="https://img.shields.io/badge/اللغة-🇸🇦_العربية-ffd700?style=for-the-badge&labelColor=0d1033" alt="النسخة العربية" /></a>
  <a href="README.md"><img src="https://img.shields.io/badge/Language-🇺🇸_English-4f8cff?style=for-the-badge" alt="English README" /></a>
</p>

<!-- شارات المشروع -->
<p>
  <img src="https://img.shields.io/badge/الإصدار-0.1.0-4f8cff?style=flat-square&logo=semanticrelease&logoColor=white" alt="Version 0.1.0" />
  <img src="https://img.shields.io/badge/المنصة-Windows_10_%2F_11-0078D6?style=flat-square&logo=windows&logoColor=white" alt="Windows 10/11" />
  <img src="https://img.shields.io/badge/Electron-35.0-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron 35" />
  <img src="https://img.shields.io/badge/React-19.0-61DAFB?style=flat-square&logo=react&logoColor=0a0a1a" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.7" />
  <img src="https://img.shields.io/badge/Three.js-0.187-000000?style=flat-square&logo=threedotjs&logoColor=white" alt="Three.js 0.187" />
  <img src="https://img.shields.io/badge/الاختبارات-132_ناجح_%2829_ملف%29-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest 132 Passing" />
  <img src="https://img.shields.io/badge/الرخصة-MIT-ffd700?style=flat-square" alt="MIT License" />
</p>

<!-- تنقل سريع -->
<p>
  <a href="#-طاقم-المجموعة-الشمسية"><b>🪐 الشخصيات</b></a> •
  <a href="#-المميزات-الأساسية"><b>✨ المميزات</b></a> •
  <a href="#-المعمارية-والأمان"><b>🏗️ المعمارية</b></a> •
  <a href="#-التشغيل-السريع"><b>🚀 التشغيل السريع</b></a> •
  <a href="#-أوامر-التحقق-والبناء"><b>🧪 الاختبارات</b></a> •
  <a href="#-مركز-التوثيق"><b>📚 التوثيق</b></a>
</p>

</div>

<p align="center">
  <img src="docs/assets/orbit-divider.svg" alt="" width="100%" />
</p>

<div dir="rtl">

> [!NOTE]
> **محلي أولاً بالصميم (Local-First):** يعمل **Zack AI** محلياً بنسبة 100% دون اشتراط تسجيل دخول أو حساب سحابي. تبقى محادثاتك وإشاراتك المرجعية وملاحظاتك على جهازك، ولا تغادر مفاتيح API عملية Electron الرئيسية (`safeStorage`)، بينما تبقى المزامنة السحابية ومراقبة الشاشة وتنفيذ المهام اختيارية بالكامل وبموافقتك الصريحة.

**Zack AI** هو رفيق ذكاء اصطناعي تفاعلي لسطح مكتب ويندوز ثنائي اللغة (**العربية / الإنجليزية** مع دعم كامل لاتجاه **RTL / LTR**)، مبني باستخدام **Electron** و **React** و **TypeScript** و **Three.js**. يجمع بين مسرح ثلاثي الأبعاد حقيقي داخل المحادثة والنافذة العائمة على سطح المكتب، وتوجيه ذكي متعدد المزودين، ووكيل مهام تكراري محمي بصلاحيات محددة، وإرشاد للشاشة بتحقق UIA، وحلقة صوت تفاعلية، ودراسة مستندات PDF.js، وفهرسة معرفة محلية، ومزامنة سحابية اختيارية مشفرة.

---

## 🪐 طاقم المجموعة الشمسية

</div>

<div align="center">
  <img src="docs/assets/solar-cast.jpg" alt="طاقم المجموعة الشمسية في Zack AI: الشمس، القمر، الأرض، المريخ" width="100%" />
</div>

<br />

<div dir="rtl">

تحت مظلة هوية **Zack AI** الموحدة (تنتقل التفضيلات القديمة `'zack'` تلقائياً إلى **الأرض**)، تتشارك **الشخصيات السماوية الست** نفس مزودي الذكاء الاصطناعي والصلاحيات والذاكرة والأدوات، مع مظللات ورسوميات **Three.js** ثلاثية الأبعاد بخرائط `CC BY 4.0`، وعيون ثلاثية الأبعاد مدمجة ومتفاعلة مع الحالة والمؤشر، وأوامر شخصية بالعربية والإنجليزية وصوت مخصص لكل رفيق (`src/shared/characters/catalog.ts`):

| الشخصية | التصنيف | الدور والتخصص | البصمة البصرية |
| :---: | :--- | :--- | :--- |
| 🌍 **الأرض (الرفيق الافتراضي)** | كوكب | المرافق اليومي المتوازن والشرح التعليمي الصبور | محيطات وقارات وسحب وأضواء ليلية وعيون مدمجة وغلاف جوي |
| ☀️ **الشمس (Sun)** | نجم | التحفيز، التلخيص السريع، وبث النشاط أثناء العمل والمذاكرة | حبيبات شمسية وبقع داكنة وهالة إكليلية GLSL ناعمة وعيون متباينة |
| 🌙 **القمر (Moon)** | قمر طبيعي | المذاكرة العميقة، القراءة الهادئة، والشرح المتأني قليل الإزعاج | سطح قمري بفوهات واقعية وتوهج أفقي هادئ وعيون متزنة |
| 🔴 **المريخ (Mars)** | كوكب | الاختبارات القصيرة، تحديات الاسترجاع النشط، والإنجاز السريع | تربة أكاسيد حمراء بفوهات وحلقة مدارية أسلوبية مميزة (فوبوس/ديموس) |
| 🪐 **زُحَل (Saturn)** | كوكب | التخطيط المنهجي، التلخيص المعمق، وترتيب المشاريع الطويلة | عملاق غازي ذهبي بحلقات جليدية متحدة المركز وفجوة كاسيني شفافة |
| 🔵 **نبتون (Neptune)** | كوكب | البحث الاستكشافي، التحليل الخوارزمي، وحل المسائل الدقيقة | عملاق جليدي أزرق عميق بتيارات جوية وهالة قطبية صافية |

<details>
<summary><b>🎮 سلوكيات الشخصية العائمة والحجم والحركة المقيّدة والفقاعات الذكية</b></summary>

- **الاختصار العام السريع:** اضغط <kbd>Ctrl</kbd>+<kbd>Space</kbd> من أي مكان في ويندوز لإظهار أو إخفاء النافذة الرئيسية مع بقاء زاك نشطاً في شريط النظام (System Tray).
- **تحجيم مرن وشفافية نظيفة:** اختيار الحجم (`صغير / متوسط / كبير`) مع الحفاظ على التمركز وبدون أي إطار مربع أو قص لهالة الشمس أو حلقات زُحَل (`CustomBlending` متوافق مع `premultiplied alpha`).
- **حركة تلقائية مقيّدة وأولوية للسحب اليدوي:** حركة هادئة حول حافة/زاوية الراحة تتوقف فوراً (لمدة 25 ثانية) عند سحب الشخصية أو النقر عليها، وتنضبط في أوضاع `focus` و`quiet` و`hidden` و`reducedMotion`.
- **فقاعات ذكية وشريط إجراءات المحادثة:** تموضع ذكي لا يغطي وجه الكوكب ولا يخرج عن حواف الشاشة مع توقيت مرن، وعارض `Markdown` آمن مع نسخ الكود وإعادة التوليد والتعديل وإعادة الإرسال.

</details>

</div>

<p align="center">
  <img src="docs/assets/orbit-divider.svg" alt="" width="100%" />
</p>

<div dir="rtl">

## ✨ المميزات الأساسية

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🧠 تعدد مزودي الذكاء والتوجيه الذكي</h3>
      <ul>
        <li><b>سجل <code>AIProvider</code> موحد:</b> يدعم <b>Google Gemini</b> (اكتشاف النماذج الحية + تعافي تلقائي من خطأ 404)، و<b>OpenAI</b> والواجهات المتوافقة، و<b>Anthropic Claude</b>، و<b>Ollama</b> المحلي بدون إنترنت (<code>127.0.0.1:11434</code>).</li>
        <li><b>التوجيه حسب القدرات:</b> يختار النموذج الأنسب تلقائياً حسب المهمة (<code>chat</code>, <code>coding</code>, <code>reasoning</code>, <code>vision</code>, <code>document_analysis</code>, <code>web_research</code>, <code>tool_planning</code>) أو يدوياً، مع بحث ويب اختياري عبر HTTPS محمي ضد SSRF.</li>
        <li><b>ضبط الميزانية والخصوصية:</b> حدود يومية للرموز والتكلفة، وفحص الذاكرة المتاحة لنماذج Ollama، وتوجيه البيانات الحساسة محلياً.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🤖 وكيل مهام محمي وأدوات آمنة</h3>
      <ul>
        <li><b>تخطيط ← موافقة ← تنفيذ ← تحقق:</b> منسّق خطوات محكوم بحد أقصى للخطوات ومهلة زمنية وإلغاء فوري عبر <code>AbortSignal</code>.</li>
        <li><b>حارس المسارات الصارم:</b> فحص المسارات الحقيقية ومنع الهروب عبر Symlinks/Junctions ومسارات UNC وأسماء Windows المحجوزة، داخل المجلدات المعتمدة فقط.</li>
        <li><b>معاينة المخاطر والتراجع:</b> معاينة واضحة مع فروقات الأسطر قبل الكتابة أو النقل أو الحذف أو تشغيل التطبيقات، مع سجل تراجع <code>RollbackJournal</code> وسجل تدقيق أمني.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🖥️ المساعدة المرئية المحدودة للشاشة</h3>
      <ul>
        <li><b>بموافقتك وبوقت محدد:</b> معطلة افتراضياً؛ تدعم لقطة لمرة واحدة أو جلسة مراقبة مؤقتة لنافذة أو شاشة مع شريط <b>إيقاف مؤقت / إيقاف فوري</b> ظاهر دائماً.</li>
        <li><b>إخفاء حقول كلمات المرور:</b> حجب تلقائي لعناصر كلمات المرور في شجرة UI Automation ومنع أي إجراء آلي يستهدفها.</li>
        <li><b>إرشاد وتحقق بصري:</b> خطوات مساعدة عملية وإجراءات منخفضة/متوسطة الخطورة مع التقاط تحقق بعد التنفيذ.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🎤 الصوت ثنائي اللغة وحركة الشفاه</h3>
      <ul>
        <li><b>دعم العربية والإنجليزية:</b> التقاط صوتي بنظام اضغط للتحدث الآمن عبر <b>Gemini STT السحابي</b> (يتطلب إنترنت ومفتاح Gemini API)، ونطق محلي عبر <b>Windows SAPI (مع نبرة SSML)</b> أو محرك المتصفح لجميع الشخصيات الست.</li>
        <li><b>المقاطعة الفورية (Barge-In):</b> إيقاف النطق فور مقاطعته، والتحكم في السرعة والصوت، واختيار أجهزة الميكروفون والسماعة.</li>
        <li><b>نبض الهالة المتزامن مع الصوت:</b> ربط قياسات النطق أو مستوى الصوت الموثق (<code>speech-telemetry.ts</code>) بتوهج الغلاف الجوي والهالة ثلاثية الأبعاد في كلتا النافذتين.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>📚 مساحة دراسة PDF.js متكاملة</h3>
      <ul>
        <li><b>قارئ PDF محلي:</b> عرض عالي الدقة عبر <code>pdfjs-dist</code> مع تحديد النص والتكبير والتنقل والبحث داخل المستند.</li>
        <li><b>إشارات وملاحظات دائمة:</b> حفظ الإشارات المرجعية والاقتباسات محلياً في Dexie v2 (<code>zack-ai-db</code>).</li>
        <li><b>شرح واختبارات موثقة بالصفحة:</b> تلخيص وشرح النصوص المحددة وتوليد اختبارات تفاعلية وقراءة بصوت عالٍ مع ذكر رقم الصفحة.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🧩 الذاكرة والمهارات وفهرسة الملفات</h3>
      <ul>
        <li><b>مركز الذاكرة الانتقائية:</b> ذاكرة <code>preferences</code> و <code>project</code> و <code>episodic</code> يتحكم فيها المستخدم مع حجب تلقائي للأسرار.</li>
        <li><b>مهارات محققة ببصمة SHA-256:</b> 8 مهارات مدمجة + إمكانية إضافة مهارات معزولة داخل كتل <code>&lt;UNTRUSTED_SKILL_DATA&gt;</code>.</li>
        <li><b>فهرس معرفة محلي:</b> بحث تزايدي موثق برقم السطر داخل مجلداتك المعتمدة مع فصله تماماً عن الذاكرة الشخصية.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>☁️ المزامنة الاختيارية والنسخ الاحتياطي</h3>
      <ul>
        <li><b>Supabase مع RLS صارم:</b> مزامنة اختيارية للمحادثات والرسائل والذكريات المصرح بها وفق سياسات <code>auth.uid() = user_id</code>.</li>
        <li><b>العمل دون إنترنت وحل التعارضات:</b> طابور محلي موثوق، وحذف آمن (Tombstones)، وحل تعارض ثلاثي (<code>keep_local</code>, <code>keep_remote</code>, <code>preserve_both</code>).</li>
        <li><b>نسخ احتياطي خالٍ من الأسرار:</b> تصدير واستيراد ملفات JSON (<code>ZackBackupBundle</code>) دون تضمين أي مفاتيح API أو جلسات دخول.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🛡️ التشخيص والخصوصية والتحديثات</h3>
      <ul>
        <li><b>تقارير أعطال منقحة:</b> مسح تلقائي لـ <code>AIza...</code> و <code>sk-...</code> ورموز <code>Bearer</code> والمفاتيح الخاصة وكلمات المرور قبل الحفظ محلياً.</li>
        <li><b>مؤشرات الأداء الحية:</b> عرض زمن الإقلاع واستهلاك الذاكرة والمعالج وبيانات الشاشات المتصلة.</li>
        <li><b>تحديثات بموافقتك:</b> فحص وتحميل التحديثات يدوياً عبر GitHub Releases دون إعادة تشغيل إجبارية (<code>autoDownload = false</code>).</li>
      </ul>
    </td>
  </tr>
</table>

</div>

<p align="center">
  <img src="docs/assets/orbit-divider.svg" alt="" width="100%" />
</p>

<div dir="rtl">

## 🏗️ المعمارية والأمان

يفصل **Zack AI** تماماً بين واجهات العرض وصلاحيات نظام التشغيل؛ لا تملك الواجهة أي وصول إلى Node.js ولا تلمس مفاتيح API أبداً.

</div>

<div dir="ltr">

```mermaid
flowchart TB
  subgraph OS["Windows Host & External Services"]
    DPAPI["🔐 Windows DPAPI (safeStorage)"]
    FS["📁 Approved Local Roots"]
    AI["🤖 Gemini · OpenAI · Claude · Ollama"]
    SUPA["☁️ Optional Supabase (RLS)"]
  end

  subgraph MAIN["Electron Main Process (Node.js)"]
    WIN["Windows & Tray Manager"]
    IPC["IPC Handlers + Sender Validator"]
    ROUTE["Provider Registry & Model Router"]
    AGENT["Agent Orchestrator + Path Guard + Rollback"]
    COMP["Screen Capture & UIA Redactor"]
    VOICE["Voice STT / TTS + Lip-Sync"]
    SYNC["Sync Engine & Redacted Diagnostics"]
  end

  subgraph PRELOAD["Typed Preload Bridges (contextBridge)"]
    P1["window.electronAPI"]
    P2["window.petAPI"]
  end

  subgraph RENDERER["Sandboxed Renderers (contextIsolation: true, sandbox: true)"]
    UI["⚛️ React 19 + Zustand + Dexie v4 + PDF.js + 3D Showroom"]
    PET["🪐 Three.js 3D Desktop Overlay (Sun · Moon · Earth · Mars · Saturn · Neptune)"]
  end

  UI <--> P1
  PET <--> P2
  P1 <--> IPC
  P2 <--> IPC
  IPC --> WIN & ROUTE & AGENT & COMP & VOICE & SYNC
  ROUTE --> DPAPI & AI
  AGENT --> FS
  SYNC --> SUPA
```

</div>

<div dir="rtl">

<details>
<summary><b>🔄 دورة عمل وكيل المهام والموافقات (مخطط الحالات)</b></summary>

<div dir="ltr">

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> planning: ProviderAgentPlanner
  planning --> awaiting_approval: Medium / High Risk Tool
  planning --> running: Low Risk Read-Only Tool
  awaiting_approval --> running: User Approves Preview
  awaiting_approval --> cancelled: User Rejects
  running --> verifying: Execute + PathGuard + RollbackJournal
  verifying --> completed: Post-Action Check Passed
  verifying --> failed: Verification Failed
  running --> interrupted: Unexpected App Shutdown
```

</div>

</details>

<details>
<summary><b>📂 هيكل المشروع والأدوات الآمنة (10) والمهارات المدمجة (8)</b></summary>

<div dir="ltr">

```text
zack-ai/
├── .github/workflows/ci.yml        # فحص تلقائي على ويندوز (lint, typecheck, test, build)
├── build/                          # أيقونات ويندوز ورسوم NSIS (icon.ico, BMPs, installer.nsh)
├── docs/
│   ├── assets/                     # البنر الرئيسي وسجل مصادر CC BY 4.0 (ASSET_SOURCES.md)
│   ├── decisions/                  # وثائق القرارات المعمارية ADR 001–004
│   └── security/                   # دليل الأمان والخصوصية والتعافي
├── src/
│   ├── main/                       # العملية الرئيسية (Providers, Agent, Voice, Sync, Security)
│   ├── pet/                        # نافذة سطح المكتب الموحدة بمحرك Three.js ثلاثي الأبعاد
│   ├── preload/                    # جسور contextBridge الآمنة
│   ├── renderer/                   # واجهة React 19 و معرض المدار ثلاثي الأبعاد و Dexie v4
│   └── shared/                     # الأنواع المشتركة ونواة Three.js وكتالوج الشخصيات
├── supabase/migrations/            # جداول المزامنة وسياسات Row-Level Security
└── tests/                          # 25 ملف اختبار / 99 اختباراً (وحدة، أمان، تكامل، E2E)
```

</div>

**الأدوات المسموح بها للوكيل (`10`):** `list_directory` · `read_file` · `search_files` · `create_file` · `write_file` · `move_file` · `delete_file` · `get_system_info` · `launch_app` · `run_workspace_command` *(معطّل افتراضياً؛ اختياري بأوامر محددة)*

**المهارات المدمجة (`8`):** `windows-admin` · `file-organization` · `python-dev` · `web-dev` · `pdf-analysis` · `research-assistant` · `data-analysis` · `study-revision`

</details>

</div>

<p align="center">
  <img src="docs/assets/orbit-divider.svg" alt="" width="100%" />
</p>

<div dir="rtl">

## 🧰 التقنيات المستخدمة

</div>

<div align="center">

| الطبقة | التقنيات |
| :--- | :--- |
| **بيئة سطح المكتب** | ![Electron](https://img.shields.io/badge/Electron_35-47848F?style=for-the-badge&logo=electron&logoColor=white) ![Node.js](https://img.shields.io/badge/Node.js_22-339933?style=for-the-badge&logo=nodedotjs&logoColor=white) ![Windows](https://img.shields.io/badge/NSIS_Installer-0078D6?style=for-the-badge&logo=windows&logoColor=white) |
| **الواجهة والرسوميات ثلاثية الأبعاد** | ![React](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB) ![TypeScript](https://img.shields.io/badge/TypeScript_5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white) ![Three.js](https://img.shields.io/badge/Three.js_0.187-000000?style=for-the-badge&logo=threedotjs&logoColor=white) ![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS_4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white) |
| **الحالة والبيانات والمستندات** | ![Zustand](https://img.shields.io/badge/Zustand_5-443E38?style=for-the-badge&logo=react&logoColor=white) ![Dexie](https://img.shields.io/badge/Dexie_4_%28IndexedDB%29-0F172A?style=for-the-badge) ![PDF.js](https://img.shields.io/badge/PDF.js-EC1C24?style=for-the-badge&logo=adobeacrobatreader&logoColor=white) ![i18next](https://img.shields.io/badge/i18next_AR%2FEN-26A69A?style=for-the-badge&logo=i18next&logoColor=white) |
| **الذكاء الاصطناعي والسحابة** | ![Gemini](https://img.shields.io/badge/Google_Gemini-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white) ![OpenAI](https://img.shields.io/badge/OpenAI_Compatible-412991?style=for-the-badge&logo=openai&logoColor=white) ![Anthropic](https://img.shields.io/badge/Anthropic_Claude-191919?style=for-the-badge&logo=anthropic&logoColor=white) ![Ollama](https://img.shields.io/badge/Ollama_Local-000000?style=for-the-badge&logo=ollama&logoColor=white) ![Supabase](https://img.shields.io/badge/Supabase_RLS-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white) |
| **الجودة والبناء** | ![Vite](https://img.shields.io/badge/Electron--Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white) ![Vitest](https://img.shields.io/badge/Vitest_3-6E9F18?style=for-the-badge&logo=vitest&logoColor=white) ![ESLint](https://img.shields.io/badge/ESLint_9-4B32C3?style=for-the-badge&logo=eslint&logoColor=white) |

</div>

<p align="center">
  <img src="docs/assets/orbit-divider.svg" alt="" width="100%" />
</p>

<div dir="rtl">

## 🚀 التشغيل السريع

### المتطلبات الأساسية
- نظام **Windows 10 / 11** (64-bit)
- **Node.js 22+** و **npm**
- *(اختياري)* مفتاح API لـ **Gemini** أو **OpenAI** أو **Anthropic** (تُدخل مباشرة داخل **الإعدادات ← مفاتيح API** وتُشفر عبر Windows DPAPI) — **أو** تشغيل **[Ollama](https://ollama.com/download)** محلياً للعمل دون إنترنت.

### التثبيت والتشغيل

</div>

<div dir="ltr">

```bash
# 1. استنساخ المستودع
git clone https://github.com/Dev-KAIDO/zack-ai.git
cd zack-ai

# 2. تثبيت الحزم
npm install

# 3. تشغيل Zack AI في وضع التطوير
npm run dev
```

</div>

<div dir="rtl">

> [!TIP]
> يمكنك إعداد مفاتيح API ونماذج Ollama المحلية والشخصيات والصوت والمزامنة مباشرة من داخل شاشة **الإعدادات** في التطبيق، أو نسخ ملف [`.env.example`](.env.example) إلى `.env` للقيم الافتراضية المحلية.

</div>

<p align="center">
  <img src="docs/assets/orbit-divider.svg" alt="" width="100%" />
</p>

<div dir="rtl">

## 🧪 أوامر التحقق والبناء

| الأمر | الوظيفة |
| :--- | :--- |
| `npm run dev` | تشغيل بيئة التطوير الفورية لـ Electron + Vite |
| `npm run lint` | فحص الكود باستخدام ESLint v9 عبر `src/` |
| `npm run typecheck` | التحقق الصارم من الأنواع (`tsc --noEmit`) |
| `npm run test` | تشغيل جميع الاختبارات (**29 ملف اختبار / 132 اختباراً**: وحدة، أمان، تكامل، E2E) |
| `npm run build` | بناء حزم الإنتاج في `dist/` و `dist-electron/` |
| `npm run package:dir` | إنشاء نسخة ويندوز غير مضغوطة في `release/win-unpacked/` |
| `npm run package` | إنشاء مثبّت ويندوز NSIS (`release/Zack AI Setup 0.1.0.exe`) |

<details>
<summary><b>🛡️ تفاصيل منظومة الاختبارات والأمان (29 ملفاً · 132 اختباراً)</b></summary>

- **اختبارات الأمان (`6`):** `ipc-validator`, `secure-storage`, `path-guard`, `computer-use-safety`, `skills-and-knowledge`, `sync-rls-and-secrets`
- **اختبارات الوحدة (`20`):** `provider-registry`, `adapters-and-ollama`, `model-router`, `agent-orchestrator`, `rollback-journal`, `observation-session`, `voice-service`, `characters-and-study`, `memory-service`, `sync-engine`, `pet-bounds`, `preferences-store`, `i18n-locales`, `file-capabilities-and-parsers`, `pdf-retrieval-and-memory`, `celestial-engine`, `installer-and-release`, `phase1-correctness`, `ui-overlay-positioning`, `web-research-and-routing`
- **اختبارات التكامل والتشغيل (`3`):** `hardening-and-recovery`, `assistant-capabilities-e2e`, `electron-startup.e2e`
- **التكامل المستمر (CI):** يعمل تلقائياً مع كل `push` أو `pull_request` على `main` و `develop` عبر [`.github/workflows/ci.yml`](.github/workflows/ci.yml) على `windows-latest`.

</details>

## 📚 مركز التوثيق

- 🔐 **[دليل الأمان والخصوصية والتعافي](docs/security/security-and-privacy.md)** — حدود العزل، تشفير DPAPI، حماية المسارات، حجب كلمات المرور، وتنقيح تقارير الأعطال
- 🏛️ **[ADR-001: معمارية التطبيق](docs/decisions/001-architecture.md)** — الفصل بين العمليات وجسور Preload وتنظيم الوحدات
- 🔌 **[ADR-002: تجريد مزودي الذكاء](docs/decisions/002-provider-abstraction.md)** — واجهة `AIProvider` والبث المباشر وعزل المفاتيح
- 💾 **[ADR-003: التخزين المحلي الدائم](docs/decisions/003-local-persistence.md)** — مخطط Dexie v4 / IndexedDB وإدارة الحالة عبر Zustand
- 🪟 **[ADR-004: مثبّت ويندوز NSIS ودعم العربية](docs/decisions/004-windows-installer.md)** — الهوية البصرية، معالجة RTL، وحفظ بيانات المستخدم عند الإزالة
- 🎨 **[سجل مصادر الأصول الفلكية](docs/assets/ASSET_SOURCES.md)** — تراخيص CC BY 4.0 وبصمات SHA-256 لجميع الخرائط والرسوم
- 📝 **[سجل التغييرات](CHANGELOG.md)** — ملخص التطويرات والتحقق عبر المراحل الثماني
- 🗄️ **[مخطط مزامنة Supabase RLS](supabase/migrations/0001_initial_sync_schema.sql)** — الجداول السحابية وسياسات Row-Level Security

---

</div>

<div align="center">

<p>
  <b>صُنع بـ 🪐 بواسطة <a href="https://github.com/Dev-KAIDO">Dev-KAIDO</a></b> • مرخّص برخصة <b>MIT</b>
</p>

<sub>إذا أعجبك مشروع Zack AI، لا تنسَ دعم المستودع بنجمة ⭐</sub>

</div>

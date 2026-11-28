/**
 * Built-in Candidate Skills (Master Plan v3.0 §8).
 *
 * Each skill declares narrow tool dependencies and explicit scopes,
 * never granting itself unapproved permissions.
 *
 * @module main/skills/builtin-skills
 */

import type { SkillInstallInput } from '../../shared/types';

export const BUILTIN_SKILL_DEFINITIONS: SkillInstallInput[] = [
  {
    id: 'windows-admin',
    version: '1.0.0',
    name: 'Windows Help & Administration',
    nameAr: 'مساعدة وإدارة ويندوز',
    description: 'Inspect system specs, open safe system tools, and guide Windows troubleshooting.',
    descriptionAr: 'فحص مواصفات النظام، فتح أدوات ويندوز الآمنة، والإرشاد لحل المشكلات.',
    instructions:
      'Use get_system_info to inspect hardware/OS first. Only propose launch_app for allowlisted safe Windows tools when needed, and explain steps clearly.',
    supportedTaskTypes: ['diagnostics', 'system_help'],
    requiredTools: ['get_system_info', 'launch_app'],
    requiredScopes: ['system:read', 'app:launch_allowlisted'],
    inputSchema: '{ "goal": "string" }',
    outputSchema: '{ "report": "string" }',
  },
  {
    id: 'file-organization',
    version: '1.0.0',
    name: 'File Organization',
    nameAr: 'تنظيم الملفات الآمن',
    description: 'List, categorize, and organize files strictly inside user-approved directories.',
    descriptionAr: 'استعراض وتصنيف وتنظيم الملفات داخل المجلدات المعتمدة فقط مع معاينة قبل النقل.',
    instructions:
      'First run list_directory or search_files inside the approved root. Propose move_file or create_file steps with clear folder structure and await approval.',
    supportedTaskTypes: ['file_organization', 'cleanup'],
    requiredTools: ['list_directory', 'search_files', 'create_file', 'move_file'],
    requiredScopes: ['files:read', 'files:write_approved'],
    inputSchema: '{ "approvedDir": "path" }',
    outputSchema: '{ "organizedCount": "number" }',
  },
  {
    id: 'python-dev',
    version: '1.0.0',
    name: 'Python Development',
    nameAr: 'تطوير مشاريع بايثون',
    description: 'Scaffold clean Python project files, modules, and unit tests inside approved directories.',
    descriptionAr: 'تجهيز هيكل مشاريع بايثون وملفاتها واختباراتها داخل المجلدات المعتمدة.',
    instructions:
      'Inspect target approved folder first via list_directory, then create modular Python source files (main.py, requirements.txt, README.md, tests) via create_file. Never claim tests were executed unless run in an approved runtime.',
    supportedTaskTypes: ['coding', 'scaffolding'],
    requiredTools: ['list_directory', 'read_file', 'create_file', 'write_file'],
    requiredScopes: ['files:read', 'files:write_approved'],
    inputSchema: '{ "projectName": "string", "targetDir": "path" }',
    outputSchema: '{ "createdFiles": "string[]" }',
  },
  {
    id: 'web-dev',
    version: '1.0.0',
    name: 'Web Development',
    nameAr: 'تطوير الويب',
    description: 'Generate clean HTML/CSS/JS/TS web page scaffolds and inspect existing project files.',
    descriptionAr: 'بناء ملفات وصفحات الويب ومراجعتها داخل المجلدات المعتمدة.',
    instructions:
      'Inspect existing structure with list_directory and read_file before creating or updating HTML, CSS, or TypeScript files.',
    supportedTaskTypes: ['coding', 'web'],
    requiredTools: ['list_directory', 'read_file', 'search_files', 'create_file', 'write_file'],
    requiredScopes: ['files:read', 'files:write_approved'],
    inputSchema: '{ "targetDir": "path" }',
    outputSchema: '{ "files": "string[]" }',
  },
  {
    id: 'pdf-analysis',
    version: '1.0.0',
    name: 'PDF & Document Analysis',
    nameAr: 'تحليل المستندات وملفات PDF',
    description: 'Extract structured summaries, action items, and citations from local text/docs.',
    descriptionAr: 'تلخيص المستندات واستخراج النقاط الأساسية والتوثيق المرجعي.',
    instructions:
      'Read only explicitly approved document files with read_file and summarize accurately with section/line citations. Never fabricate facts outside the file.',
    supportedTaskTypes: ['document_analysis', 'summary'],
    requiredTools: ['list_directory', 'read_file', 'search_files', 'create_file'],
    requiredScopes: ['files:read', 'files:write_approved'],
    inputSchema: '{ "filePath": "path" }',
    outputSchema: '{ "summary": "string" }',
  },
  {
    id: 'research-assistant',
    version: '1.0.0',
    name: 'Research Assistant',
    nameAr: 'مساعد البحث والتلخيص',
    description: 'Synthesize local notes and structure research outlines inside approved folders.',
    descriptionAr: 'تجميع الملاحظات البحثية وبناء خطط وتقارير منظمة داخل المجلدات المعتمدة.',
    instructions:
      'Search existing approved notes with search_files and read_file, then organize structured markdown outlines using create_file.',
    supportedTaskTypes: ['research', 'writing'],
    requiredTools: ['list_directory', 'search_files', 'read_file', 'create_file'],
    requiredScopes: ['files:read', 'files:write_approved'],
  },
  {
    id: 'data-analysis',
    version: '1.0.0',
    name: 'Data Analysis',
    nameAr: 'تحليل البيانات والملفات النصية',
    description: 'Inspect CSV/JSON/log datasets inside approved folders and write structured summary reports.',
    descriptionAr: 'قراءة ملفات CSV/JSON والسجلات داخل المجلدات المعتمدة وإعداد تقارير تحليلية.',
    instructions:
      'Read the target dataset with read_file, identify key patterns/anomalies truthfully without inventing numbers, and write a markdown report if requested.',
    supportedTaskTypes: ['data', 'analysis'],
    requiredTools: ['list_directory', 'read_file', 'search_files', 'create_file'],
    requiredScopes: ['files:read', 'files:write_approved'],
  },
  {
    id: 'study-revision',
    version: '1.0.0',
    name: 'Study & Revision Assistant',
    nameAr: 'مساعد المذاكرة والمراجعة',
    description: 'Generate study guides, flashcards, and self-test markdown notes from approved study files.',
    descriptionAr: 'تحويل ملفات الدراسة المعتمدة إلى بطاقات مراجعة وأسئلة تدريبية.',
    instructions:
      'Read approved study notes via read_file, then generate clear revision cards or quiz sheets with create_file.',
    supportedTaskTypes: ['study', 'education'],
    requiredTools: ['list_directory', 'read_file', 'create_file'],
    requiredScopes: ['files:read', 'files:write_approved'],
  },
];

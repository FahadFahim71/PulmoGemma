# PulmoGemma Next.js Frontend

The frontend interface for PulmoGemma is a professional Next.js 14 Web Application built to offer real-time diagnostic visual feedback, patient intake forms, and high-fidelity PDF letterhead exports.

## Core Features

*   **Dynamic Intake Form (`src/app/page.tsx`)**: Collects patient demographics, smoking history (pack-years), and coordinates hardware diagnostics like microphone inputs.
*   **Intelligent Sliding-Window Scanner (`src/app/scan/page.tsx`)**: Guides clinicians through exact auscultation placements, plays live audio previews, and collects chest X-rays/CT files.
*   **EHR Patient Registry (`src/app/dashboard/page.tsx`)**: Maintains a complete local database of patient records, searchable by ID and filterable by triage risk parameters.
*   **Acoustic & Guidelines Compilation (`src/app/results/page.tsx`)**: Streams real-time pipeline progress indicators during local Gemma 4 inference and prints multi-language PDF medical reports with clinic verification stamp placeholders.
*   **Interactive Fluid Backdrop (`src/components/KineticGrid.tsx`)**: Implements an interactive vector grid using HTML5 Canvas that morphs and glows dynamically in response to mouse movement.

## Dev Server Setup

Install dependencies and start the development server:

```bash
# Install node packages
npm install

# Start Next.js development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the application interface.

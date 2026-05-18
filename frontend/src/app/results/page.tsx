"use client";

import React, { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { useTriage } from "@/components/TriageContext";
import Image from "next/image";

// Simple Markdown-like renderer for Bold and Newlines
const SimpleMarkdown = ({ text }: { text: string }) => {
  if (!text) return null;
  const lines = text.split('\n');
  return (
    <>
      {lines.map((line, i) => {
        const parts = line.split(/(\*\*.*?\*\*)/g);
        return (
          <p key={i} className="mb-2.5">
            {parts.map((part, j) => {
              if (part.startsWith('**') && part.endsWith('**')) {
                return <strong key={j} className="font-bold text-slate-100">{part.slice(2, -2)}</strong>;
              }
              return part;
            })}
          </p>
        );
      })}
    </>
  );
};

export default function ResultsPage() {
  const router = useRouter();
  const { data, setData, resetData } = useTriage();
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState("Establishing pipeline connection…");
  const [streamDone, setStreamDone] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);
  const hasRun = useRef(false);

  // Dynamic Translation and Export Modal States
  const [isLanguageModalOpen, setIsLanguageModalOpen] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState("Spanish");
  const [isTranslating, setIsTranslating] = useState(false);
  const [pdfReportText, setPdfReportText] = useState<string | null>(null);
  const [triggerPrint, setTriggerPrint] = useState(false);

  useEffect(() => {
    if (!data.audioBlob) {
      router.push("/");
      return;
    }

    if (hasRun.current) return;
    hasRun.current = true;

    async function startTriage() {
      setLoading(true);
      setProgress(0);
      setStatusMessage("Connecting to local triage pipeline…");
      setData(prev => ({ ...prev, report: "", copdScore: null }));

      const formData = new FormData();
      formData.append("audio_file", data.audioBlob!);
      if (data.xrayFile) formData.append("xray_file", data.xrayFile);
      formData.append("name", data.name);
      formData.append("age", data.age.toString());
      formData.append("pack_years", data.packYears.toString());
      formData.append("target_language", "English"); // Initial triage is always in standard English

      try {
        const response = await fetch("http://localhost:8000/api/triage", {
          method: "POST",
          body: formData,
        });

        if (!response.body) return;
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;

            if (trimmed.startsWith("data: ")) {
              const rawData = trimmed.slice(6);
              if (rawData === "[DONE]") {
                setStreamDone(true);
                break;
              }

              try {
                const parsed = JSON.parse(rawData);

                if (parsed.status === "acoustic") {
                  setProgress(parsed.progress || 15);
                  setStatusMessage(parsed.message || "Running Google HeAR analysis…");
                } else if (parsed.status === "visual") {
                  setProgress(parsed.progress || 40);
                  setStatusMessage(parsed.message || "Parsing radiographic image data…");
                } else if (parsed.status === "rag") {
                  setProgress(parsed.progress || 65);
                  setStatusMessage(parsed.message || "Querying offline clinical guidelines…");
                } else if (parsed.status === "llm") {
                  setProgress(parsed.progress || 85);
                  setStatusMessage(parsed.message || "Synthesizing medical report…");
                }

                if (parsed.copd_score !== undefined) {
                  setData(prev => ({ ...prev, copdScore: parsed.copd_score }));
                }

                if (parsed.report_chunk) {
                  setData(prev => ({ ...prev, report: prev.report + parsed.report_chunk }));
                }

                if (parsed.report) {
                  setData(prev => ({ ...prev, report: parsed.report }));
                }

                if (parsed.patient_id) {
                  setData(prev => ({ ...prev, patientId: parsed.patient_id }));
                }
              } catch (err) {
                console.error("Failed to parse SSE JSON:", rawData, err);
              }
            }
          }
        }
      } catch (err) {
        console.error("Triage pipeline failed:", err);
      } finally {
        setLoading(false);
      }
    }

    startTriage();
  }, [data.audioBlob, data.name, data.age, data.packYears, data.xrayFile, setData, router]);

  const handleExportPDF = async () => {
    if (!data.report) return;

    if (selectedLanguage.toLowerCase() === "english") {
      setPdfReportText(data.report);
      setIsLanguageModalOpen(false);
      setTriggerPrint(true);
      return;
    }

    setIsTranslating(true);
    try {
      const response = await fetch("http://localhost:8000/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: data.report,
          target_language: selectedLanguage,
          patient_id: data.patientId
        }),
      });

      if (response.ok) {
        const result = await response.json();
        const translatedText = result.translated_text;

        // Construct dual-language layout (Appended English Standard at end)
        const dualReportContent = `## Clinical Report (${selectedLanguage})\n${translatedText}\n\n---\n\n## Standardized Clinical Record (English)\n${data.report}`;

        setPdfReportText(dualReportContent);
        setIsLanguageModalOpen(false);
        setTriggerPrint(true);
      } else {
        alert("Failed to translate the clinical report. Exporting in English standard.");
        setPdfReportText(data.report);
        setIsLanguageModalOpen(false);
        setTriggerPrint(true);
      }
    } catch (err) {
      console.error("Translation failed:", err);
      setPdfReportText(data.report);
      setIsLanguageModalOpen(false);
      setTriggerPrint(true);
    } finally {
      setIsTranslating(false);
    }
  };

  // Wait for React to paint the dual-language DOM before opening print dialog
  useEffect(() => {
    if (triggerPrint && pdfReportText !== null) {
      window.print();
      setTriggerPrint(false);
      setTimeout(() => {
        setPdfReportText(null);
      }, 1000);
    }
  }, [triggerPrint, pdfReportText]);

  const getRiskColor = (score: number) => {
    if (score < 0.4) return "text-green-400";
    if (score < 0.7) return "text-yellow-400";
    return "text-red-500";
  };

  const getRiskLabel = (score: number) => {
    if (score < 0.4) return "Low";
    if (score < 0.7) return "Moderate";
    return "High";
  };

  const getRiskBadgeStyles = (score: number) => {
    if (score < 0.4) return "bg-green-500/10 text-green-400 border border-green-500/30";
    if (score < 0.7) return "bg-yellow-500/10 text-yellow-400 border border-yellow-500/30";
    return "bg-red-500/10 text-red-400 border border-red-500/30";
  };

  // State-of-the-art Clinical Progress Loader Screen
  if (loading) {
    return (
      <div className="max-w-xl mx-auto space-y-10 py-12 animate-fadeIn text-center">
        <header className="space-y-3 flex flex-col items-center">
          <Image
            src="/logo.png"
            alt="PulmoGemma Logo"
            width={240}
            height={120}
            priority
            className="object-contain"
          />
          <h1 className="text-3xl font-black bg-gradient-to-r from-white via-slate-100 to-slate-400 bg-clip-text text-transparent tracking-tight mt-2">COPD Diagnostic Core Active</h1>
          <p className="text-sm font-medium text-slate-500">Running offline multimodal triage analysis & GOLD clinical guidelines retrieval</p>
        </header>

        <div className="bg-slate-900/40 backdrop-blur-md p-8 rounded-3xl border border-slate-800/85 space-y-8 shadow-2xl">
          {/* Pulsing Visual Loader Icon */}
          <div className="relative w-20 h-20 mx-auto flex items-center justify-center">
            <div className="absolute inset-0 bg-blue-500/10 rounded-full animate-ping" />
            <div className="w-14 h-14 bg-slate-950 border border-blue-500/30 rounded-full flex items-center justify-center shadow-lg">
              <svg className="w-6 h-6 text-blue-400 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
            </div>
          </div>

          <div className="space-y-3.5">
            <div className="flex justify-between items-center text-xs font-bold uppercase tracking-widest text-slate-400 px-1">
              <span>{statusMessage}</span>
              <span className="text-blue-400 font-mono text-sm tracking-normal">{progress}%</span>
            </div>

            {/* Elegant Gradient Progress Bar */}
            <div className="w-full bg-slate-950 rounded-full h-2.5 overflow-hidden border border-slate-800/50">
              <div
                className="bg-gradient-to-r from-blue-500 via-cyan-500 to-indigo-500 h-full transition-[width] duration-500 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          {/* Detailed Pipeline Checkpoints */}
          <div className="border-t border-slate-800/80 pt-6 space-y-4 text-left">
            <h4 className="text-[10px] uppercase font-black tracking-widest text-slate-500 mb-2">Diagnostic Pipeline Status</h4>

            <div className="flex items-center gap-3.5 text-xs">
              <span className="flex-shrink-0">
                {progress > 15 ? (
                  <svg className="w-4 h-4 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" /></svg>
                ) : progress === 15 ? (
                  <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <svg className="w-4 h-4 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                )}
              </span>
              <span className={`font-semibold tracking-wide ${progress >= 15 ? "text-slate-300" : "text-slate-600"}`}>
                Acoustic COPD Triage (Google HeAR sliding window analysis)
              </span>
            </div>

            <div className="flex items-center gap-3.5 text-xs">
              <span className="flex-shrink-0">
                {progress > 40 ? (
                  <svg className="w-4 h-4 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" /></svg>
                ) : progress === 40 ? (
                  <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <svg className="w-4 h-4 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                )}
              </span>
              <span className={`font-semibold tracking-wide ${progress >= 40 ? "text-slate-300" : "text-slate-600"}`}>
                Multi-Modal Imaging Extraction (Radiographic Vision Prep)
              </span>
            </div>

            <div className="flex items-center gap-3.5 text-xs">
              <span className="flex-shrink-0">
                {progress > 65 ? (
                  <svg className="w-4 h-4 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" /></svg>
                ) : progress === 65 ? (
                  <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <svg className="w-4 h-4 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                )}
              </span>
              <span className={`font-semibold tracking-wide ${progress >= 65 ? "text-slate-300" : "text-slate-600"}`}>
                GOLD / WHO Clinical Guidelines Local Retrieval (RAG)
              </span>
            </div>

            <div className="flex items-center gap-3.5 text-xs">
              <span className="flex-shrink-0">
                {progress > 85 ? (
                  <svg className="w-4 h-4 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" /></svg>
                ) : progress === 85 ? (
                  <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <svg className="w-4 h-4 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                )}
              </span>
              <span className={`font-semibold tracking-wide ${progress >= 85 ? "text-slate-300" : "text-slate-600"}`}>
                Local LLM Clinical Synthesis (Gemma 4 Orchestration)
              </span>
            </div>
          </div>
        </div>

        <p className="text-[10px] text-slate-500 italic leading-relaxed font-medium">
          All computations are executed strictly offline locally to guarantee maximum privacy and HIPAA patient data compliance.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-10 pb-16 print:p-0">
      {/* Header with Logo and Action Buttons */}
      <header className="flex flex-col sm:flex-row justify-between sm:items-end gap-6 border-b border-slate-800 pb-6 print:hidden">
        <div className="space-y-2">
          <div className="flex flex-col">
            <Image
              src="/logo.png"
              alt="PulmoGemma Logo"
              width={240}
              height={120}
              priority
              className="object-contain -ml-2"
            />
            <p className="text-xs font-bold uppercase tracking-[0.2em] bg-gradient-to-r from-blue-400 to-cyan-400 bg-clip-text text-transparent pl-1 mt-1">
              Multimodal COPD Diagnostic Report
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <button
            onClick={() => { resetData(); router.push("/"); }}
            className="bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-700 text-slate-200 px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-[background-color,border-color,transform] duration-200 active:scale-95 text-xs uppercase tracking-wider shadow-md"
          >
            <svg className="w-4 h-4 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            New Patient
          </button>
          <button
            onClick={() => setIsLanguageModalOpen(true)}
            disabled={!streamDone}
            className="bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-[background-color,border-color,transform] duration-200 active:scale-95 text-xs uppercase tracking-wider shadow-md"
          >
            <svg className="w-4 h-4 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-3a2 2 0 00-2-2H9a2 2 0 00-2 2v3a2 2 0 002 2zm5-17V7a4 4 0 00-8 0v4h8z" />
            </svg>
            Print PDF
          </button>
        </div>
      </header>

      {/* Language Selection Modal */}
      {isLanguageModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md print:hidden p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 max-w-md w-full space-y-6 shadow-2xl animate-fadeIn">
            <div className="space-y-2">
              <h3 className="text-xl font-bold text-slate-100 flex items-center gap-2">
                <svg className="w-5 h-5 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                </svg>
                Export Diagnostic PDF
              </h3>
              <p className="text-slate-400 text-sm leading-relaxed font-medium">
                Select the target language for the clinical report. If a non-English language is selected, a localized patient copy is generated, and the standardized English medical record is automatically appended to the end of the PDF.
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-widest text-slate-500">Report Language</label>
              <select
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 focus:ring-2 focus:ring-blue-500 outline-none text-slate-200 font-semibold cursor-pointer text-sm"
                value={selectedLanguage}
                onChange={(e) => setSelectedLanguage(e.target.value)}
                disabled={isTranslating}
              >
                <option value="English">🇺🇸 English (Standard)</option>
                <option value="Spanish">🇪🇸 Spanish (Español)</option>
                <option value="French">🇫🇷 French (Français)</option>
                <option value="Urdu">🇵🇰 Urdu (اردو)</option>
                <option value="Arabic">🇸🇦 Arabic (العربية)</option>
              </select>
            </div>

            <div className="flex gap-4">
              <button
                onClick={() => setIsLanguageModalOpen(false)}
                disabled={isTranslating}
                className="flex-1 bg-slate-800/80 hover:bg-slate-800 text-slate-400 hover:text-slate-200 py-3 rounded-2xl font-bold transition-[background-color,color] duration-200 text-xs uppercase tracking-wider disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleExportPDF}
                disabled={isTranslating}
                className="flex-1 bg-blue-950/40 hover:bg-blue-900/50 border border-blue-900/40 hover:border-blue-750/50 text-blue-400 hover:text-blue-300 py-3 rounded-2xl font-bold transition-all duration-200 flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 text-xs uppercase tracking-wider"
              >
                {isTranslating ? (
                  <>
                    <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" /></svg>
                    Translating…
                  </>
                ) : (
                  "Export"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <div ref={printRef} className="space-y-8 bg-slate-950/20 print:bg-white print:text-black">
        {/* Printable Hospital Letterhead */}
        <div className="hidden print:block border-b-2 border-slate-950 pb-4 mb-6">
          <div className="flex justify-between items-end">
            <div>
              <h1 className="text-2xl font-black tracking-tight text-slate-900">PULMOGEMMA RESPIRATORY DIAGNOSTIC CENTER</h1>
              <p className="text-xs text-slate-500 font-semibold uppercase tracking-wider">Advanced Offline Respiratory Triage & Decision Support</p>
            </div>
            <div className="text-right text-xs text-slate-500 font-mono">
              <p>Classification: Confidential Clinical Record</p>
              <p>Date Generated: {new Date().toLocaleDateString()}</p>
            </div>
          </div>
        </div>

        {/* Header Summary */}
        <header className="bg-slate-900/40 backdrop-blur-md print:bg-slate-50 p-8 rounded-3xl border border-slate-800/85 print:border-slate-200">
          <div className="flex flex-col md:flex-row justify-between gap-8">
            <div className="space-y-6 flex-1">
              <h1 className="text-2xl font-bold flex items-center gap-3 text-slate-100 print:text-black">
                <svg className="w-6 h-6 text-blue-400 print:text-slate-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Pulmonary Triage Report
              </h1>

              <div className="grid grid-cols-2 gap-x-12 gap-y-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Patient Name</p>
                  <p className="text-base font-bold text-slate-200 print:text-black mt-0.5">{data.name}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Patient ID</p>
                  <p className="text-base font-bold font-mono text-blue-400 print:text-black mt-0.5">{data.patientId || "--"}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Patient Age</p>
                  <p className="text-base font-bold text-slate-200 print:text-black mt-0.5 font-variant-numeric:tabular-nums">{data.age} Years</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Smoking History</p>
                  <p className="text-base font-bold text-slate-200 print:text-black mt-0.5 font-variant-numeric:tabular-nums">{data.packYears} Pack-Years</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Visual Data</p>
                  <p className="text-base font-bold text-slate-200 print:text-black mt-0.5">{data.xrayFile ? "X-Ray/CT Provided" : "None"}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Report Status</p>
                  <p className="text-base font-bold text-green-400 print:text-black mt-0.5">Completed</p>
                </div>
              </div>
            </div>

            {/* Risk Gauge */}
            <div className="flex flex-col items-center justify-center p-6 bg-slate-950/80 print:bg-white rounded-2xl border border-slate-800/80 print:border-slate-200 min-w-[200px]">
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-4">Acoustic COPD Index</p>
              <div className="relative flex items-center justify-center">
                <svg className="w-32 h-32 transform -rotate-90">
                  <circle cx="64" cy="64" r="58" stroke="currentColor" strokeWidth="12" fill="transparent" className="text-slate-850 print:text-slate-200" />
                  {data.copdScore !== null && (
                    <circle
                      cx="64" cy="64" r="58" stroke="currentColor" strokeWidth="12" fill="transparent"
                      strokeDasharray={2 * Math.PI * 58}
                      strokeDashoffset={2 * Math.PI * 58 * (1 - data.copdScore)}
                      className={`${getRiskColor(data.copdScore)} transition-[stroke-dashoffset] duration-1000`}
                    />
                  )}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className={`text-2xl font-black font-mono tracking-tighter ${data.copdScore !== null ? getRiskColor(data.copdScore) : 'text-slate-500'}`}>
                    {data.copdScore !== null ? `${(data.copdScore * 100).toFixed(0)}%` : "--"}
                  </span>
                </div>
              </div>
              <p className={`mt-3.5 font-bold uppercase text-[10px] tracking-wider px-3.5 py-1 rounded-full ${data.copdScore !== null ? getRiskBadgeStyles(data.copdScore) : 'text-slate-500'}`}>
                {data.copdScore !== null ? getRiskLabel(data.copdScore) : "Processing…"}
              </p>
            </div>
          </div>
        </header>

        {/* Diagnostic Report Content */}
        <section className="bg-slate-900/30 backdrop-blur-md print:bg-white p-8 rounded-3xl border border-slate-800/80 print:border-none">
          <div className="flex items-center gap-3 text-blue-400 mb-6 print:hidden border-b border-slate-800/40 pb-4">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            <h2 className="font-bold uppercase tracking-wider text-xs text-slate-300">Automated Triage Assessment</h2>
          </div>

          <div className="text-slate-300 print:text-black leading-relaxed text-sm font-medium">
            <SimpleMarkdown text={pdfReportText || data.report} />
          </div>
        </section>

        {/* Professional Clinical Guidelines & Recommendations */}
        <section className="bg-slate-900/30 backdrop-blur-md print:bg-white p-8 rounded-3xl border border-slate-800/80 print:border-slate-200 space-y-6">
          <div className="flex items-center gap-3 text-blue-400 border-b border-slate-850 print:border-slate-200 pb-4">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
            <h2 className="font-bold uppercase tracking-wider text-xs text-slate-100 print:text-black">Patient Care & Clinical Guidelines</h2>
          </div>

          <div className="grid md:grid-cols-2 gap-8 text-sm text-slate-400 print:text-black">
            {/* Column 1 */}
            <div className="space-y-6">
              <div className="space-y-2">
                <h3 className="font-bold text-blue-400 print:text-slate-800 flex items-center gap-2 text-xs uppercase tracking-wider">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" /></svg>
                  Smoking Cessation Plan
                </h3>
                <p className="leading-relaxed text-sm">
                  Based on a history of <strong className="text-slate-300 font-bold font-variant-numeric:tabular-nums">{data.packYears} pack-years</strong>, immediate cessation is the single most effective clinical intervention to stop the progression of airflow limitations.
                </p>
                <ul className="list-disc list-inside space-y-1.5 text-xs text-slate-500 print:text-slate-600">
                  <li>Consider Nicotine Replacement Therapy (NRT) patches, gums, or lozenges.</li>
                  <li>Join a structured behavioral support program (e.g. 1-800-QUIT-NOW).</li>
                  <li>Identify and mitigate behavioral smoking triggers (stress, social habits).</li>
                </ul>
              </div>

              <div className="space-y-2">
                <h3 className="font-bold text-blue-400 print:text-slate-800 flex items-center gap-2 text-xs uppercase tracking-wider">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>
                  Pulmonologist Consultation
                </h3>
                <p className="leading-relaxed text-sm">
                  Direct evaluation by a respiratory specialist (Pulmonologist) is highly recommended.
                </p>
                <ul className="list-disc list-inside space-y-1.5 text-xs text-slate-500 print:text-slate-600">
                  <li><strong>High Risk (&gt;70%):</strong> Urgent referral within 48-72 hours.</li>
                  <li><strong>Moderate Risk (40-70%):</strong> Consultation within 14 days.</li>
                  <li><strong>Low Risk (&lt;40%):</strong> General clinical baseline assessment.</li>
                </ul>
              </div>
            </div>

            {/* Column 2 */}
            <div className="space-y-6">
              <div className="space-y-2">
                <h3 className="font-bold text-blue-400 print:text-slate-800 flex items-center gap-2 text-xs uppercase tracking-wider">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10a2 2 0 01-2 2h-2a2 2 0 01-2-2zm9 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
                  Spirometry (FEV1/FVC) testing
                </h3>
                <p className="leading-relaxed text-sm">
                  confirm diagnosis with gold standard pre- and post-bronchodilator spirometry to quantify obstruction.
                </p>
                <ul className="list-disc list-inside space-y-1.5 text-xs text-slate-500 print:text-slate-600">
                  <li>Measure Forced Expiratory Volume in 1 second (FEV1).</li>
                  <li>Check Forced Vital Capacity (FVC) ratio.</li>
                  <li>FEV1/FVC &lt; 0.70 confirms persistent airflow limitation.</li>
                </ul>
              </div>

              <div className="space-y-2">
                <h3 className="font-bold text-blue-400 print:text-slate-800 flex items-center gap-2 text-xs uppercase tracking-wider">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
                  Trigger mitigation
                </h3>
                <p className="leading-relaxed text-sm">
                  Mitigate environmental triggers to protect lung parenchyma from oxidative stress.
                </p>
                <ul className="list-disc list-inside space-y-1.5 text-xs text-slate-500 print:text-slate-600">
                  <li>Avoid secondhand tobacco smoke and vaporizers.</li>
                  <li>Monitor local air quality index (AQI) forecasts.</li>
                  <li>Minimize exposure to biomass fuel smoke and chemical fumes.</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Signature Line for physical records */}
        <section className="grid grid-cols-2 gap-12 pt-12 text-slate-900 font-medium border-t border-slate-200 print:grid hidden">
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider mb-8">Lead Triage Clinician</p>
            <div className="border-b border-slate-300 w-full h-8" />
            <p className="text-xs text-slate-500 mt-2">Signature & Credentials</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider mb-8">Verification Stamp</p>
            <div className="border border-slate-300 rounded-lg w-40 h-16 flex items-center justify-center text-[10px] text-slate-400 border-dashed">
              Place Clinic Stamp Here
            </div>
            <p className="text-xs text-slate-500 mt-2">Date: ________________________</p>
          </div>
        </section>
      </div>

      <style jsx global>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fadeIn {
          animation: fadeIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        @media print {
          body {
            background-color: white !important;
            color: black !important;
          }
          main {
            max-width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          .print\\:hidden {
            display: none !important;
          }
          .bg-slate-50 {
            background-color: #f8fafc !important;
            border-color: #cbd5e1 !important;
          }
          .text-green-400 { color: #15803d !important; }
          .text-yellow-400 { color: #a16207 !important; }
          .text-red-500 { color: #b91c1c !important; }
        }
      `}</style>
    </div>
  );
}

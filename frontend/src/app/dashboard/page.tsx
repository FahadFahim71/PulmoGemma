"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";


interface PatientRecord {
  id: string;
  name: string;
  age: number;
  pack_years: number;
  copd_score: number;
  report_english: string;
  translated_reports: { [key: string]: string };
  created_at: string;
}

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
                return <strong key={j} className="font-bold text-slate-200">{part.slice(2, -2)}</strong>;
              }
              return part;
            })}
          </p>
        );
      })}
    </>
  );
};

export default function DashboardPage() {
  const router = useRouter();
  const [records, setRecords] = useState<PatientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [riskFilter, setRiskFilter] = useState("all");

  // Selected Record View Modal States
  const [selectedRecord, setSelectedRecord] = useState<PatientRecord | null>(null);
  const [viewLanguage, setViewLanguage] = useState("English");

  // Export PDF States from Dashboard
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportRecord, setExportRecord] = useState<PatientRecord | null>(null);
  const [exportLanguage, setExportLanguage] = useState("English");
  const [isTranslating, setIsTranslating] = useState(false);
  const [printText, setPrintText] = useState<string | null>(null);

  useEffect(() => {
    async function fetchRecords() {
      try {
        const response = await fetch("http://localhost:8000/api/records");
        if (response.ok) {
          const data = await response.json();
          setRecords(data.reverse()); // Show newest first
        }
      } catch (err) {
        console.error("Failed to load clinical records:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchRecords();
  }, []);

  const getRiskLabel = (score: number) => {
    if (score < 0.4) return "Low";
    if (score < 0.7) return "Moderate";
    return "High";
  };

  const getRiskColor = (score: number) => {
    if (score < 0.4) return "bg-green-500/10 text-green-400 border border-green-500/30";
    if (score < 0.7) return "bg-yellow-500/10 text-yellow-400 border border-yellow-500/30";
    return "bg-red-500/10 text-red-400 border border-red-500/30";
  };

  const getRiskCircleColor = (score: number) => {
    if (score < 0.4) return "text-green-400";
    if (score < 0.7) return "text-yellow-400";
    return "text-red-500";
  };

  // Filter Logic
  const filteredRecords = records.filter(rec => {
    const matchesSearch = rec.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      rec.id.toLowerCase().includes(searchQuery.toLowerCase());

    if (riskFilter === "all") return matchesSearch;
    const riskLabel = getRiskLabel(rec.copd_score).toLowerCase();
    return matchesSearch && riskLabel === riskFilter;
  });

  // Calculate Metrics
  const totalPatients = records.length;
  const highRiskCount = records.filter(r => r.copd_score >= 0.7).length;
  const modRiskCount = records.filter(r => r.copd_score >= 0.4 && r.copd_score < 0.7).length;
  const lowRiskCount = records.filter(r => r.copd_score < 0.4).length;
  const avgCopdIndex = totalPatients > 0
    ? (records.reduce((acc, curr) => acc + curr.copd_score, 0) / totalPatients * 100).toFixed(0)
    : 0;

  // Handle Dynamic Translation & Print from Dashboard
  const handleDashboardPrint = async () => {
    if (!exportRecord) return;

    if (exportLanguage.toLowerCase() === "english") {
      setPrintText(exportRecord.report_english);
      setIsExportModalOpen(false);
      setTimeout(() => {
        window.print();
        setPrintText(null);
        setExportRecord(null);
      }, 500);
      return;
    }

    // Check if translation is already cached in local database record
    if (exportRecord.translated_reports[exportLanguage]) {
      const cachedTranslation = exportRecord.translated_reports[exportLanguage];
      const dualContent = `## Clinical Report (${exportLanguage})\n${cachedTranslation}\n\n---\n\n## Standardized Clinical Record (English)\n${exportRecord.report_english}`;
      setPrintText(dualContent);
      setIsExportModalOpen(false);
      setTimeout(() => {
        window.print();
        setPrintText(null);
        setExportRecord(null);
      }, 500);
      return;
    }

    // If not cached, translate on-demand
    setIsTranslating(true);
    try {
      const response = await fetch("http://localhost:8000/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: exportRecord.report_english,
          target_language: exportLanguage,
          patient_id: exportRecord.id
        }),
      });

      if (response.ok) {
        const result = await response.json();
        const translatedText = result.translated_text;

        // Update local records array to cache translation immediately in session
        setRecords(prev => prev.map(rec => {
          if (rec.id === exportRecord.id) {
            return {
              ...rec,
              translated_reports: {
                ...rec.translated_reports,
                [exportLanguage]: translatedText
              }
            };
          }
          return rec;
        }));

        const dualContent = `## Clinical Report (${exportLanguage})\n${translatedText}\n\n---\n\n## Standardized Clinical Record (English)\n${exportRecord.report_english}`;
        setPrintText(dualContent);
        setIsExportModalOpen(false);
        setTimeout(() => {
          window.print();
          setPrintText(null);
          setExportRecord(null);
        }, 500);
      } else {
        alert("Translation failed. Printing in English standard.");
        setPrintText(exportRecord.report_english);
        setIsExportModalOpen(false);
        setTimeout(() => {
          window.print();
          setPrintText(null);
          setExportRecord(null);
        }, 500);
      }
    } catch (err) {
      console.error(err);
      setPrintText(exportRecord.report_english);
      setIsExportModalOpen(false);
      setTimeout(() => {
        window.print();
        setPrintText(null);
        setExportRecord(null);
      }, 500);
    } finally {
      setIsTranslating(false);
    }
  };

  // Delete Patient Record Handler
  const handleDeleteRecord = async (id: string) => {
    if (!confirm("⚠️ CLINICAL RECORD PURGE WARNING:\nAre you sure you want to permanently delete this clinical record from the local registry? This action cannot be undone and complies with local data deletion standards.")) return;
    try {
      const response = await fetch(`http://localhost:8000/api/records/${id}`, {
        method: "DELETE",
      });
      if (response.ok) {
        setRecords(prev => prev.filter(rec => rec.id !== id));
      } else {
        alert("Failed to delete the patient record.");
      }
    } catch (err) {
      console.error("Failed to delete record:", err);
      alert("Failed to delete record due to network error.");
    }
  };

  return (
    <div className="space-y-8 pb-12 print:p-0">
      {/* Printable Report Section (Only active during dashboard prints) */}
      {printText && exportRecord && (
        <div className="hidden print:block space-y-8 bg-white text-black p-0">
          <div className="border-b-2 border-slate-950 pb-4 mb-6">
            <div className="flex justify-between items-end">
              <div>
                <h1 className="text-2xl font-black tracking-tight text-slate-900">PULMOGEMMA RESPIRATORY DIAGNOSTIC CENTER</h1>
                <p className="text-xs text-slate-500 font-semibold uppercase tracking-wider">Advanced Offline Respiratory Triage & Decision Support</p>
              </div>
              <div className="text-right text-xs text-slate-500 font-mono">
                <p>Classification: Confidential Clinical Record</p>
                <p>Date Generated: {exportRecord.created_at}</p>
              </div>
            </div>
          </div>

          <header className="bg-slate-50 p-8 rounded-3xl border border-slate-200">
            <div className="flex justify-between gap-8">
              <div className="space-y-6">
                <h1 className="text-3xl font-bold flex items-center gap-3">
                  📄 Pulmonary Triage Report
                </h1>

                <div className="grid grid-cols-2 gap-x-12 gap-y-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Patient Name</p>
                    <p className="text-xl font-semibold">{exportRecord.name}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Patient ID</p>
                    <p className="text-xl font-semibold font-mono">{exportRecord.id}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Patient Age</p>
                    <p className="text-xl font-semibold">{exportRecord.age} Years</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Smoking History</p>
                    <p className="text-xl font-semibold">{exportRecord.pack_years} Pack-Years</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Visual Data</p>
                    <p className="text-xl font-semibold">Triage History Record</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Report Status</p>
                    <p className="text-xl font-semibold">Completed</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center p-6 bg-white rounded-2xl border border-slate-200 min-w-[200px]">
                <p className="text-xs font-bold uppercase tracking-widest text-slate-500 mb-4">Acoustic COPD Index</p>
                <div className="relative flex items-center justify-center">
                  <svg className="w-32 h-32 transform -rotate-90">
                    <circle cx="64" cy="64" r="58" stroke="currentColor" strokeWidth="12" fill="transparent" className="text-slate-200" />
                    <circle
                      cx="64" cy="64" r="58" stroke="currentColor" strokeWidth="12" fill="transparent"
                      strokeDasharray={2 * Math.PI * 58}
                      strokeDashoffset={2 * Math.PI * 58 * (1 - exportRecord.copd_score)}
                      className={getRiskCircleColor(exportRecord.copd_score)}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className={`text-2xl font-black ${getRiskCircleColor(exportRecord.copd_score)}`}>
                      {(exportRecord.copd_score * 100).toFixed(0)}%
                    </span>
                  </div>
                </div>
                <p className={`mt-2 font-bold uppercase text-xs ${getRiskCircleColor(exportRecord.copd_score)}`}>
                  {getRiskLabel(exportRecord.copd_score)}
                </p>
              </div>
            </div>
          </header>

          <section className="bg-white p-8 rounded-none border-none">
            <div className="text-black leading-relaxed">
              <SimpleMarkdown text={printText} />
            </div>
          </section>

          {/* Guidelines Section */}
          <section className="bg-white p-8 rounded-3xl border border-slate-200 space-y-6">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-4">
              <h2 className="font-bold uppercase tracking-widest text-sm text-black">Patient Care & Clinical Guidelines</h2>
            </div>
            <div className="grid grid-cols-2 gap-6 text-sm text-black">
              <div className="space-y-4">
                <div className="space-y-2">
                  <h3 className="font-bold text-slate-800">Smoking Cessation Plan</h3>
                  <p className="leading-relaxed">Based on history of {exportRecord.pack_years} pack-years, cessation is critical.</p>
                </div>
                <div className="space-y-2">
                  <h3 className="font-bold text-slate-800">Pulmonologist Referral</h3>
                  <p className="leading-relaxed">Evaluation by a pulmonologist is advised according to risk metrics.</p>
                </div>
              </div>
              <div className="space-y-4">
                <div className="space-y-2">
                  <h3 className="font-bold text-slate-800">Spirometry Testing</h3>
                  <p className="leading-relaxed">Arrange GOLD standard FEV1/FVC ratios checks.</p>
                </div>
                <div className="space-y-2">
                  <h3 className="font-bold text-slate-800">Trigger Mitigation</h3>
                  <p className="leading-relaxed">Mitigate environmental particulate and smoke triggers.</p>
                </div>
              </div>
            </div>
          </section>

          <section className="grid grid-cols-2 gap-12 pt-12 text-slate-900 font-medium border-t border-slate-200">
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
      )}

      {/* Screen Interactive Dashboard Layout */}
      <div className="space-y-8 print:hidden">
        {/* Navigation Action Bar */}
        <header className="flex flex-col sm:flex-row justify-between sm:items-end gap-6 border-b border-slate-800 pb-6">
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
                Multimodal COPD Clinical Registry
              </p>
            </div>
          </div>
          <button
            onClick={() => router.push("/")}
            aria-label="Begin Triage Intake"
            className="bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-700 text-slate-200 px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-[background-color,border-color,transform] duration-200 active:scale-95 text-sm shadow-md"
          >
            <svg className="w-4 h-4 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Begin Triage Intake
          </button>
        </header>

        {/* Dynamic Metric Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-slate-900/40 border border-slate-800 p-5 rounded-2xl space-y-1 shadow-md">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Total Screened</p>
            <p className="text-3xl font-black text-slate-100 font-mono tracking-tighter">{totalPatients}</p>
          </div>
          <div className="bg-red-500/5 border border-red-500/15 p-5 rounded-2xl space-y-1 shadow-md">
            <p className="text-[10px] font-bold uppercase tracking-widest text-red-500/70">High (&gt;70%)</p>
            <p className="text-3xl font-black text-red-400 font-mono tracking-tighter">{highRiskCount}</p>
          </div>
          <div className="bg-yellow-500/5 border border-yellow-500/15 p-5 rounded-2xl space-y-1 shadow-md">
            <p className="text-[10px] font-bold uppercase tracking-widest text-yellow-500/70">Moderate (40-70%)</p>
            <p className="text-3xl font-black text-yellow-400 font-mono tracking-tighter">{modRiskCount}</p>
          </div>
          <div className="bg-green-500/5 border border-green-500/15 p-5 rounded-2xl space-y-1 shadow-md">
            <p className="text-[10px] font-bold uppercase tracking-widest text-green-500/70">Low (&lt;40%)</p>
            <p className="text-3xl font-black text-green-400 font-mono tracking-tighter">{lowRiskCount}</p>
          </div>
          <div className="bg-blue-500/5 border border-blue-500/15 p-5 rounded-2xl space-y-1 shadow-md col-span-2 lg:col-span-1">
            <p className="text-[10px] font-bold uppercase tracking-widest text-blue-500/70">Avg COPD Index</p>
            <p className="text-3xl font-black text-blue-400 font-mono tracking-tighter">{avgCopdIndex}%</p>
          </div>
        </div>

        {/* Filter Toolbar */}
        <div className="flex flex-col sm:flex-row gap-4 bg-slate-900/40 p-4 rounded-2xl border border-slate-800">
          <div className="flex-1 relative">
            <span className="absolute left-4 top-3.5 text-slate-500">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            </span>
            <input
              type="text"
              placeholder="Search by Patient Name or ID…"
              className="w-full bg-slate-950 border border-slate-800 rounded-xl py-3 pl-10 pr-4 outline-none focus:ring-2 focus:ring-blue-500/50 transition-[box-shadow] duration-200 text-slate-200 placeholder-slate-600 text-sm font-medium"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-3">
            <label className="text-[10px] font-bold uppercase text-slate-500 tracking-wider">Filter Risk</label>
            <select
              className="bg-slate-950 border border-slate-800 rounded-xl p-3 outline-none focus:ring-2 focus:ring-blue-500/50 text-xs font-bold uppercase tracking-wider text-slate-400 cursor-pointer"
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
            >
              <option value="all">All Risk Categories</option>
              <option value="high">High</option>
              <option value="moderate">Moderate</option>
              <option value="low">Low</option>
            </select>
          </div>
        </div>

        {/* Patient Database Registry Table */}
        <div className="bg-slate-900/20 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
          {loading ? (
            <div className="py-24 text-center space-y-4">
              <div className="w-8 h-8 border-2 border-blue-400 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-slate-500 text-xs font-bold uppercase tracking-wider">Synchronizing Local EHR Registry…</p>
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="py-24 text-center space-y-3">
              <svg className="w-10 h-10 text-slate-600 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
              <p className="text-slate-400 font-bold text-sm uppercase tracking-wider">No Clinical Records Found</p>
              <p className="text-slate-500 text-xs font-medium">Start a new triage screening session to log patient records.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/40 text-slate-500 text-[10px] font-bold uppercase tracking-widest">
                    <th className="p-5">Patient ID</th>
                    <th className="p-5">Name</th>
                    <th className="p-5 text-center">Age / Pack-Years</th>
                    <th className="p-5 text-center">COPD Score</th>
                    <th className="p-5 text-center">Risk Tier</th>
                    <th className="p-5">Triage Date</th>
                    <th className="p-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-850 text-sm">
                  {filteredRecords.map(rec => (
                    <tr key={rec.id} className="hover:bg-slate-900/30 transition-[background-color] duration-150 text-slate-300">
                      <td className="p-5 font-mono font-bold text-blue-400">{rec.id}</td>
                      <td className="p-5 font-bold text-slate-200">{rec.name}</td>
                      <td className="p-5 text-center font-semibold text-slate-400 font-variant-numeric:tabular-nums">
                        {rec.age} y / <span className="text-slate-600">{rec.pack_years} py</span>
                      </td>
                      <td className="p-5 text-center font-bold font-mono text-slate-200 font-variant-numeric:tabular-nums">
                        {(rec.copd_score * 100).toFixed(0)}%
                      </td>
                      <td className="p-5 text-center">
                        <span className={`px-3.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide ${getRiskColor(rec.copd_score)}`}>
                          {getRiskLabel(rec.copd_score)}
                        </span>
                      </td>
                      <td className="p-5 text-slate-500 text-xs font-semibold">{rec.created_at}</td>
                      <td className="p-5 text-right space-x-2.5 flex items-center justify-end">
                        <button
                          onClick={() => { setSelectedRecord(rec); setViewLanguage("English"); }}
                          className="bg-slate-900/80 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-slate-350 hover:text-blue-400 w-9 h-9 rounded-xl flex items-center justify-center transition-all duration-200 active:scale-95 shadow-md group"
                          title="View Clinical Report"
                          aria-label="View Clinical Report"
                        >
                          <svg className="w-5 h-5 text-slate-400 group-hover:text-blue-400 transition-colors duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.2">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          </svg>
                        </button>
                        <button
                          onClick={() => { setExportRecord(rec); setExportLanguage("English"); setIsExportModalOpen(true); }}
                          className="bg-slate-900/80 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-slate-350 hover:text-cyan-400 w-9 h-9 rounded-xl flex items-center justify-center transition-all duration-200 active:scale-95 shadow-md group"
                          title="Export Diagnostic PDF"
                          aria-label="Export Diagnostic PDF"
                        >
                          <svg className="w-5 h-5 text-slate-400 group-hover:text-cyan-400 transition-colors duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.2">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m.75 12 3 3m0 0 3-3m-3 3v-6m-1.5-9H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                          </svg>
                        </button>
                        <button
                          onClick={() => handleDeleteRecord(rec.id)}
                          className="bg-red-950/40 hover:bg-red-900/60 border border-red-900/40 hover:border-red-700/60 text-red-400 w-9 h-9 rounded-xl flex items-center justify-center transition-all duration-200 active:scale-95 shadow-md group"
                          title="Purge Patient Record"
                          aria-label="Purge Patient Record"
                        >
                          <svg className="w-5 h-5 text-red-400 group-hover:text-red-300 transition-colors duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.2">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* View Record Modal Dialog */}
      {selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4 print:hidden">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-4xl h-[85vh] flex flex-col shadow-2xl animate-fadeIn overflow-hidden">
            {/* Modal Header */}
            <div className="bg-slate-950/50 p-6 border-b border-slate-800/80 flex justify-between items-center">
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-slate-100">Patient Diagnostic Profile</h3>
                <p className="text-slate-500 text-xs font-semibold uppercase tracking-wider">Record ID: <span className="font-mono text-blue-400 font-bold tracking-normal">{selectedRecord.id}</span></p>
              </div>
              <button
                onClick={() => setSelectedRecord(null)}
                aria-label="Close Profile"
                className="text-slate-500 hover:text-slate-200 text-2xl transition font-black"
              >
                ✕
              </button>
            </div>

            {/* Modal Sub-Header (Demographics Summary) */}
            <div className="bg-slate-900/20 p-6 border-b border-slate-800/80 grid grid-cols-2 md:grid-cols-4 gap-6 text-sm">
              <div>
                <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest">Patient Name</p>
                <p className="font-bold text-slate-200 mt-1">{selectedRecord.name}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest">Age / Smoking</p>
                <p className="font-bold text-slate-200 mt-1 font-variant-numeric:tabular-nums">{selectedRecord.age} y / {selectedRecord.pack_years} pack-years</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest">COPD Index</p>
                <p className="font-bold text-slate-200 mt-1 font-variant-numeric:tabular-nums">{(selectedRecord.copd_score * 100).toFixed(0)}%</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest">Triage Date</p>
                <p className="font-bold text-slate-200 mt-1 font-variant-numeric:tabular-nums">{selectedRecord.created_at}</p>
              </div>
            </div>

            {/* Language Selection Tabs */}
            <div className="bg-slate-950/30 px-6 py-3 border-b border-slate-800/80 flex items-center justify-between">
              <div className="flex gap-2">
                <button
                  onClick={() => setViewLanguage("English")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-[background-color,color] duration-150 ${viewLanguage === "English" ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-400 hover:text-slate-200"}`}
                >
                  🇺🇸 English (Standard)
                </button>
                {Object.keys(selectedRecord.translated_reports).map(lang => (
                  <button
                    key={lang}
                    onClick={() => setViewLanguage(lang)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-[background-color,color] duration-150 ${viewLanguage === lang ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-400 hover:text-slate-200"}`}
                  >
                    🌐 {lang}
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Report Content */}
            <div className="flex-1 p-8 overflow-y-auto bg-slate-950/20">
              <div className="text-slate-300 leading-relaxed max-w-none text-sm font-medium">
                <SimpleMarkdown
                  text={viewLanguage === "English"
                    ? selectedRecord.report_english
                    : selectedRecord.translated_reports[viewLanguage]
                  }
                />
              </div>
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-950/50 p-6 border-t border-slate-800/80 flex justify-end gap-3">
              <button
                onClick={() => setSelectedRecord(null)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-5 py-2.5 rounded-xl font-bold transition text-xs uppercase tracking-wider"
              >
                Close Profile
              </button>
              <button
                onClick={() => {
                  setExportRecord(selectedRecord);
                  setExportLanguage(viewLanguage);
                  setIsExportModalOpen(true);
                }}
                className="bg-blue-950/40 hover:bg-blue-900/50 border border-blue-900/40 hover:border-blue-750/50 text-blue-400 hover:text-blue-300 px-5 py-2.5 rounded-xl font-bold transition-all duration-200 text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg"
              >
                Export PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export Language Dialog from Dashboard */}
      {isExportModalOpen && exportRecord && (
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
                Choose the PDF report language for <strong>{exportRecord.name}</strong>. If a non-English language is chosen, the system will instantly translate it (if not already cached) and append the English clinical record at the end of the A4 printout.
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-widest text-slate-500">Report Language</label>
              <select
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 focus:ring-2 focus:ring-blue-500 outline-none text-slate-200 font-semibold text-sm cursor-pointer"
                value={exportLanguage}
                onChange={(e) => setExportLanguage(e.target.value)}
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
                onClick={() => { setIsExportModalOpen(false); setExportRecord(null); }}
                disabled={isTranslating}
                className="flex-1 bg-slate-800/80 hover:bg-slate-800 text-slate-400 hover:text-slate-200 py-3 rounded-2xl font-bold transition-[background-color,color] duration-200 text-xs uppercase tracking-wider disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleDashboardPrint}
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

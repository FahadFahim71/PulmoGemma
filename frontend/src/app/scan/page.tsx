"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useTriage } from "@/components/TriageContext";

export default function ScanPage() {
  const router = useRouter();
  const { data, setData } = useTriage();
  const [activeTab, setActiveTab] = useState<"record" | "upload">("record");
  const [isRecording, setIsRecording] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [recordTime, setRecordTime] = useState(0);
  const [status, setStatus] = useState<"idle" | "countdown" | "recording" | "done">("idle");
  const [dragOver, setDragOver] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const startFlow = () => {
    setStatus("countdown");
    setCountdown(3);
  };

  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: { exact: data.deviceId } }
      });

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: "audio/wav" });
        setData(prev => ({ ...prev, audioBlob: blob }));
        setStatus("done");
        setIsRecording(false);
      };

      recorder.start();
      setIsRecording(true);
      setStatus("recording");
      setRecordTime(10);
    } catch (err) {
      console.error("Recording error:", err);
      setStatus("idle");
    }
  }, [data.deviceId, setData]);

  useEffect(() => {
    if (countdown !== null && countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => clearTimeout(timer);
    } else if (countdown === 0) {
      setCountdown(null);
      startRecording();
    }
  }, [countdown, startRecording]);

  useEffect(() => {
    if (isRecording && recordTime > 0) {
      const timer = setTimeout(() => setRecordTime(recordTime - 1), 1000);
      return () => clearTimeout(timer);
    } else if (isRecording && recordTime === 0) {
      mediaRecorderRef.current?.stop();
    }
  }, [isRecording, recordTime]);

  const handleAudioFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setData(prev => ({ ...prev, audioBlob: file }));
      setStatus("done");
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setData(prev => ({ ...prev, xrayFile: e.target.files![0] }));
    }
  };

  const handleFinish = () => {
    if (data.audioBlob) {
      router.push("/results");
    }
  };

  const handleResetAudio = () => {
    setData(prev => ({ ...prev, audioBlob: null }));
    setStatus("idle");
  };

  return (
    <div className="space-y-10 max-w-3xl mx-auto animate-fadeIn">
      {/* Header */}
      <header className="flex flex-col items-center justify-center text-center space-y-3">
        <div className="flex items-center gap-2 text-xs bg-slate-900 border border-slate-800 text-blue-400 px-3.5 py-1 rounded-full font-bold uppercase tracking-widest">
          Step 2 of 3
        </div>
        <h1 className="text-3xl font-black bg-gradient-to-r from-white via-slate-100 to-slate-400 bg-clip-text text-transparent tracking-tight">
          Multi-Modal Triage Scan
        </h1>
        <p className="text-sm font-medium text-slate-500">Acquire Acoustic auscultation data & Optional Radiographic lung imagery</p>
      </header>

      {/* Anatomical Guidelines */}
      <section className="bg-blue-500/5 border border-blue-500/10 p-6 rounded-3xl flex gap-4 items-start shadow-inner">
        <div className="p-2 rounded-xl bg-blue-500/10 text-blue-400 shrink-0">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <div className="space-y-1.5 text-sm">
          <h3 className="font-bold text-blue-400 uppercase tracking-wider text-xs">Auscultation Placement Guidelines</h3>
          <p className="text-slate-400 leading-relaxed text-sm">
            Ensure the patient is seated upright. Place the microphone firmly against the
            <span className="text-slate-200 font-semibold"> lower back (posterior basal segment) </span>
            on either the left or right side. Instruct the patient to take deep, steady breaths through their mouth.
          </p>
        </div>
      </section>

      {/* Acoustic Data Mode Ingestion Card */}
      <div className="bg-slate-900/40 backdrop-blur-md rounded-3xl border border-slate-800/80 overflow-hidden shadow-2xl transition-all duration-300 hover:border-slate-700/60">
        {/* Dual Mode Switcher Tabs */}
        {status !== "done" && status !== "recording" && status !== "countdown" && (
          <div className="flex border-b border-slate-800/80 bg-slate-950/20">
            <button
              onClick={() => setActiveTab("record")}
              className={`flex-1 py-4 text-center font-bold text-xs uppercase tracking-wider transition-[background-color,color] duration-200 ${activeTab === "record" ? "bg-slate-900/50 text-blue-400 border-b-2 border-blue-500" : "text-slate-500 hover:text-slate-300"}`}
            >
              Live Recording
            </button>
            <button
              onClick={() => setActiveTab("upload")}
              className={`flex-1 py-4 text-center font-bold text-xs uppercase tracking-wider transition-[background-color,color] duration-200 ${activeTab === "upload" ? "bg-slate-900/50 text-blue-400 border-b-2 border-blue-500" : "text-slate-500 hover:text-slate-300"}`}
            >
              File Upload
            </button>
          </div>
        )}

        <div className="p-10 flex flex-col items-center justify-center min-h-[320px] relative">
          {activeTab === "record" && (
            <>
              {status === "idle" && (
                <div className="text-center space-y-6">
                  <div className="w-20 h-20 bg-slate-950/80 rounded-full flex items-center justify-center mx-auto border border-slate-800 shadow-md">
                    <svg className="w-8 h-8 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                    </svg>
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-slate-200 font-bold text-lg">Auscultation Sound Capture</h3>
                    <p className="text-xs text-slate-500">Record a clean 10-second breath sample</p>
                  </div>
                  <button
                    onClick={startFlow}
                    className="bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white px-8 py-3 rounded-full font-bold transition-[transform,background-color] duration-200 active:scale-95 text-xs uppercase tracking-wider shadow-lg shadow-blue-500/10"
                  >
                    Start 10s Recording
                  </button>
                </div>
              )}

              {status === "countdown" && (
                <div className="text-center space-y-4">
                  <div className="text-7xl font-black bg-gradient-to-r from-blue-400 to-cyan-500 bg-clip-text text-transparent animate-[pulse_1s_infinite]">
                    {countdown}
                  </div>
                  <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Prepare Audio Device Placement…</p>
                </div>
              )}

              {status === "recording" && (
                <div className="text-center space-y-6">
                  <div className="relative">
                    <div className="w-24 h-24 bg-red-500/10 rounded-full flex items-center justify-center mx-auto animate-[pulse_1.5s_infinite]">
                      <div className="w-16 h-16 bg-red-600 rounded-full flex items-center justify-center shadow-inner">
                        <svg className="w-6 h-6 text-white animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                        </svg>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold tracking-widest text-red-500 uppercase">Acoustic Rec Active</h3>
                    <p className="text-4xl font-black font-mono text-slate-100">{recordTime}s</p>
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === "upload" && status !== "done" && (
            <div className="text-center space-y-6 w-full max-w-md">
              <div className="w-16 h-16 bg-slate-950/80 rounded-full flex items-center justify-center mx-auto border border-slate-800 shadow-md">
                <svg className="w-6 h-6 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-slate-300">Select clinical breath cycle audio file</p>
              <label
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files[0]) { setData(prev => ({ ...prev, audioBlob: e.dataTransfer.files[0] })); setStatus("done"); } }}
                className={`border-2 border-dashed rounded-2xl p-8 block text-center cursor-pointer transition-[border-color,background-color] duration-250 w-full group ${dragOver ? "border-blue-500 bg-blue-500/5" : "border-slate-800 hover:border-slate-700 bg-slate-950/20"}`}
              >
                <input
                  type="file"
                  className="hidden"
                  accept="audio/*"
                  onChange={handleAudioFileUpload}
                />
                <span className="text-slate-500 group-hover:text-blue-400 transition-[color] duration-200 text-xs font-bold uppercase tracking-wider block">
                  {data.audioBlob ? "Replace Audio File" : "Choose Audio / Drag & Drop"}
                </span>
                <span className="text-[10px] text-slate-600 mt-1 block">WAV, MP3, or FLAC standard formats</span>
              </label>
            </div>
          )}

          {status === "done" && (
            <div className="text-center space-y-6 animate-fadeIn w-full max-w-md">
              <div className="w-16 h-16 bg-green-500/10 rounded-full flex items-center justify-center mx-auto border border-green-500/20">
                <svg className="w-6 h-6 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="text-slate-200 font-bold text-lg">Auscultation Waveform Locked</h3>

              {data.audioBlob && (
                <div className="bg-slate-950/60 p-5 rounded-2xl border border-slate-800/80 flex flex-col items-center gap-3 w-full shadow-inner">
                  <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest">Acoustic Playback Preview</p>
                  <audio
                    controls
                    className="h-9 w-full accent-blue-500"
                    src={URL.createObjectURL(data.audioBlob)}
                  />
                </div>
              )}

              <button
                onClick={handleResetAudio}
                className="text-slate-500 text-xs font-semibold hover:text-red-400 transition-[color] duration-200 flex items-center gap-1.5 mx-auto"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                Purge Sound & Start Over
              </button>
            </div>
          )}
        </div>
      </div>

      {/* X-Ray Upload */}
      <div className="bg-slate-900/40 backdrop-blur-md p-8 rounded-3xl border border-slate-800/80 space-y-6 shadow-2xl transition-all duration-300 hover:border-slate-700/60">
        <div className="flex items-center justify-between border-b border-slate-800/50 pb-4">
          <div className="flex items-center gap-3 text-blue-400">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <h2 className="font-bold uppercase tracking-wider text-xs text-slate-200">Radiographic Data (Optional)</h2>
          </div>
          {data.xrayFile && (
            <span className="text-[10px] font-bold bg-green-500/10 border border-green-500/20 text-green-400 px-2.5 py-1 rounded-md uppercase tracking-wider">
              Scan Attached
            </span>
          )}
        </div>

        <label className="border-2 border-dashed border-slate-800 rounded-2xl p-8 block text-center cursor-pointer hover:border-slate-700 bg-slate-950/10 hover:bg-slate-950/20 transition-[border-color,background-color] duration-200 group">
          <input type="file" className="hidden" accept="image/*" onChange={handleFileUpload} />
          <p className="text-slate-400 group-hover:text-blue-400 transition-[color] duration-200 text-xs font-bold uppercase tracking-wider">
            {data.xrayFile ? data.xrayFile.name : "Upload Chest X-Ray / CT Scan"}
          </p>
          <p className="text-[10px] text-slate-600 mt-1">DICOM, PNG, or JPEG digital format files</p>
        </label>
      </div>

      <button
        onClick={handleFinish}
        disabled={!data.audioBlob}
        className="w-full bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-500 hover:to-emerald-500 disabled:from-slate-800 disabled:to-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold py-4 rounded-2xl transition-[transform,opacity,background-color] duration-200 active:scale-[0.99] shadow-xl shadow-green-900/10 text-sm tracking-wide uppercase"
      >
        Compile & Run Triage Assessment
      </button>
    </div>
  );
}

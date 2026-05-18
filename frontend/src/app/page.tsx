"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTriage } from "@/components/TriageContext";
import Image from "next/image";


export default function IntakePage() {
  const router = useRouter();
  const { data, setData } = useTriage();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string>("");

  useEffect(() => {
    async function getDevices() {
      try {
        await navigator.mediaDevices.getUserMedia({ audio: true });
        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const audioDevices = allDevices.filter(d => d.kind === "audioinput");
        setDevices(audioDevices);
        if (audioDevices.length > 0) {
          const firstId = audioDevices[0].deviceId;
          setSelectedDevice(firstId);
          setData(prev => ({ ...prev, deviceId: firstId }));
        }
      } catch (err) {
        console.error("Error accessing media devices:", err);
      }
    }
    getDevices();
  }, [setData]);

  const handleDeviceChange = (id: string) => {
    setSelectedDevice(id);
    setData(prev => ({ ...prev, deviceId: id }));
  };

  const handleNext = () => {
    if (data.name.trim() && data.age > 0 && selectedDevice) {
      router.push("/scan");
    }
  };

  return (
    <div className="space-y-12 animate-fadeIn max-w-4xl mx-auto">
      {/* Header with Dashboard Switcher */}
      <header className="flex flex-col sm:flex-row justify-between sm:items-end gap-6 border-b border-slate-800/80 pb-8">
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
              Advanced Multimodal COPD Triage System
            </p>
          </div>
        </div>
        <button
          onClick={() => router.push("/dashboard")}
          aria-label="Access Patient Registry"
          className="bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-700 text-slate-200 px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-[background-color,border-color,transform] duration-200 active:scale-95 text-sm shadow-md"
        >
          <svg className="w-4 h-4 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
          </svg>
          Access Patient Registry
        </button>
      </header>

      {/* Main Grid */}
      <div className="grid gap-8 md:grid-cols-2">
        {/* Patient Info */}
        <section className="bg-slate-900/40 backdrop-blur-md p-8 rounded-3xl border border-slate-800/80 space-y-6 shadow-2xl transition-all duration-300 hover:border-slate-700/60">
          <div className="flex items-center gap-3 border-b border-slate-800/50 pb-4 text-blue-400">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
            <h2 className="font-bold uppercase tracking-wider text-xs text-slate-200">Patient Demographics</h2>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-widest text-slate-500" htmlFor="patient-name">
              Patient Full Name
            </label>
            <input
              id="patient-name"
              type="text"
              autoComplete="name"
              spellCheck={false}
              className="w-full bg-slate-950 border border-slate-800/80 rounded-xl p-3.5 focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 outline-none transition-[border-color,box-shadow] duration-200 text-slate-200 placeholder-slate-600 text-sm font-medium"
              value={data.name}
              onChange={(e) => setData({ ...data, name: e.target.value })}
              placeholder="e.g. Arshad Akbar…"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-widest text-slate-500" htmlFor="patient-age">
              Age
            </label>
            <input
              id="patient-age"
              type="number"
              autoComplete="off"
              className="w-full bg-slate-950 border border-slate-800/80 rounded-xl p-3.5 focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 outline-none transition-[border-color,box-shadow] duration-200 text-slate-200 placeholder-slate-600 text-sm font-medium [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              value={data.age || ""}
              onChange={(e) => setData({ ...data, age: parseInt(e.target.value) || 0 })}
              placeholder="Enter patient age in years…"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-widest text-slate-500 flex items-center gap-2" htmlFor="patient-pack-years">
              Smoking History (Pack-Years)
            </label>
            <input
              id="patient-pack-years"
              type="number"
              autoComplete="off"
              className="w-full bg-slate-950 border border-slate-800/80 rounded-xl p-3.5 focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 outline-none transition-[border-color,box-shadow] duration-200 text-slate-200 placeholder-slate-600 text-sm font-medium [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              value={data.packYears || ""}
              onChange={(e) => setData({ ...data, packYears: parseInt(e.target.value) || 0 })}
              placeholder="Enter pack-years history…"
            />
          </div>
        </section>

        {/* Configuration */}
        <section className="bg-slate-900/40 backdrop-blur-md p-8 rounded-3xl border border-slate-800/80 space-y-6 shadow-2xl transition-all duration-300 hover:border-slate-700/60 flex flex-col">
          <div className="flex items-center gap-3 border-b border-slate-800/50 pb-4 text-blue-400">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            <h2 className="font-bold uppercase tracking-wider text-xs text-slate-200">Hardware Configuration</h2>
          </div>

          <div className="space-y-2 flex-1">
            <label className="block text-xs font-bold uppercase tracking-widest text-slate-500" htmlFor="mic-select">
              Diagnostic Microphone
            </label>
            <div className="relative">
              <select
                id="mic-select"
                className="w-full bg-slate-950 border border-slate-800/80 rounded-xl p-3.5 focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 outline-none transition-[border-color,box-shadow] duration-200 text-slate-200 font-semibold text-sm cursor-pointer appearance-none"
                value={selectedDevice}
                onChange={(e) => handleDeviceChange(e.target.value)}
              >
                {devices.map(d => (
                  <option key={d.deviceId} value={d.deviceId} className="bg-slate-950 text-slate-200">{d.label || `Microphone ${d.deviceId.slice(0, 5)}`}</option>
                ))}
                {devices.length === 0 && <option disabled>No microphones detected</option>}
              </select>
              <div className="absolute right-4 top-4 pointer-events-none text-slate-500">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" />
                </svg>
              </div>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed font-medium">Select the high-fidelity clinical digital stethoscope or lapel microphone for auscultation.</p>
          </div>

          {/* Glowing Pulse Wave Art */}
          <div className="bg-slate-950/60 border border-slate-800/60 rounded-2xl p-4 h-24 flex items-center justify-center relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-r from-blue-500/5 to-cyan-500/5" />
            <svg className="w-full h-12 text-blue-500/20" viewBox="0 0 200 40" fill="none">
              <path d="M 0,20 Q 25,20 35,20 T 45,5 T 55,35 T 65,20 Q 95,20 105,20 T 115,20 T 125,5 T 135,35 T 145,20 Q 200,20 200,20" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="animate-[pulse_2s_infinite]" />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-[10px] uppercase font-bold tracking-widest text-slate-500 bg-slate-950/90 border border-slate-800 px-3 py-1 rounded-full shadow-md">
                Device Monitoring Active
              </span>
            </div>
          </div>
        </section>
      </div>

      <button
        onClick={handleNext}
        disabled={!data.name.trim() || !data.age || !selectedDevice}
        className="w-full bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 disabled:from-slate-800 disabled:to-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold py-4 rounded-2xl transition-[transform,opacity,background-color] duration-200 active:scale-[0.99] flex items-center justify-center gap-2 group shadow-xl shadow-blue-900/10 text-sm tracking-wide uppercase"
      >
        Continue to Multi-Modal Scan
        <svg className="w-4 h-4 group-hover:translate-x-1 transition-[transform] duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M13 5l7 7-7 7M5 5l7 7-7 7" />
        </svg>
      </button>
    </div>
  );
}

"use client";

import React, { createContext, useContext, useState, ReactNode } from "react";

interface TriageData {
  patientId: string;
  name: string;
  age: number;
  packYears: number;
  language: string;
  audioBlob: Blob | null;
  xrayFile: File | null;
  deviceId: string;
  copdScore: number | null;
  report: string;
}

interface TriageContextType {
  data: TriageData;
  setData: React.Dispatch<React.SetStateAction<TriageData>>;
  resetData: () => void;
}

const initialData: TriageData = {
  patientId: "",
  name: "",
  age: 0,
  packYears: 0,
  language: "English",
  audioBlob: null,
  xrayFile: null,
  deviceId: "",
  copdScore: null,
  report: "",
};

const TriageContext = createContext<TriageContextType | undefined>(undefined);

export function TriageProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<TriageData>(initialData);

  const resetData = () => setData(initialData);

  return (
    <TriageContext.Provider value={{ data, setData, resetData }}>
      {children}
    </TriageContext.Provider>
  );
}

export function useTriage() {
  const context = useContext(TriageContext);
  if (context === undefined) {
    throw new Error("useTriage must be used within a TriageProvider");
  }
  return context;
}

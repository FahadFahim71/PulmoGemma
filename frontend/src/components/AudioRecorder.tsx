'use client';

import { useState, useRef } from 'react';

export default function AudioRecorder({ onRecordingComplete }: { onRecordingComplete: (blob: Blob) => void }) {
  const [isRecording, setIsRecording] = useState(false);
  const [timeLeft, setTimeLeft] = useState(5);
  const [recorded, setRecorded] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const startRecording = async () => {
    setErrorMsg('');
    setAudioUrl(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorderRef.current = new MediaRecorder(stream);
      chunksRef.current = [];

      mediaRecorderRef.current.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorderRef.current.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/wav' });
        const url = URL.createObjectURL(blob);
        setAudioUrl(url);
        onRecordingComplete(blob);
        setRecorded(true);
      };

      mediaRecorderRef.current.start();
      setIsRecording(true);
      setTimeLeft(5);

      timerRef.current = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            stopRecording();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (err) {
      console.error('Error accessing microphone', err);
      setErrorMsg('Microphone access denied. Please allow microphone permissions in your browser.');
    }
  };

  const stopRecording = () => {
    // Avoid stale 'isRecording' state by checking the MediaRecorder state directly
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
    }
    if (timerRef.current) clearInterval(timerRef.current);
    setIsRecording(false);
  };

  return (
    <div className="flex flex-col items-center justify-center space-y-4 p-4 border-2 border-dashed border-gray-600 rounded-lg">
      {isRecording ? (
        <div className="flex flex-col items-center">
          <div className="w-16 h-16 bg-red-500 rounded-full animate-pulse flex items-center justify-center mb-2">
            <span className="text-white font-bold">{timeLeft}s</span>
          </div>
          <p className="text-red-400 font-medium">Recording Cough...</p>
        </div>
      ) : (
        <button
          onClick={startRecording}
          className="px-6 py-3 bg-red-600 hover:bg-red-700 text-white font-bold rounded-full shadow-lg transition-colors"
        >
          {recorded ? 'Record Again' : 'Record Cough (5s)'}
        </button>
      )}

      {errorMsg && (
        <div className="text-red-400 text-sm text-center px-4 mt-2">
          {errorMsg}
        </div>
      )}

      {recorded && !isRecording && audioUrl && (
        <div className="flex flex-col items-center mt-2 space-y-3 w-full">
          <div className="text-green-400 text-sm flex items-center">
            <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
            Audio successfully captured
          </div>
          <audio src={audioUrl} controls className="w-full max-w-[250px] h-8" />
        </div>
      )}
    </div>
  );
}

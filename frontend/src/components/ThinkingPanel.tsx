'use client';

import { useState } from 'react';

export default function ThinkingPanel({ thinkingChain }: { thinkingChain: string }) {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <div className="bg-gray-800 rounded-lg overflow-hidden border border-gray-700 mt-8">
      <button 
        className="w-full px-6 py-4 flex justify-between items-center bg-gray-900 hover:bg-gray-800 transition-colors"
        onClick={() => setIsOpen(!isOpen)}
      >
        <span className="font-semibold text-gray-300 flex items-center">
          <svg className="w-5 h-5 mr-2 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          AI Reasoning Chain
        </span>
        <svg className={`w-5 h-5 text-gray-500 transform transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
      </button>
      
      {isOpen && (
        <div className="p-6 border-t border-gray-700 bg-gray-800">
          <div className="prose prose-invert max-w-none text-sm text-gray-300 whitespace-pre-wrap font-mono">
            {thinkingChain}
          </div>
        </div>
      )}
    </div>
  );
}

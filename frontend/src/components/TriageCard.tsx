export default function TriageCard({ 
  decision, 
  action, 
  confidence 
}: { 
  decision: string, 
  action: string, 
  confidence: string 
}) {
  const getCardStyle = (dec: string) => {
    const lower = dec.toLowerCase();
    if (lower.includes('severe') || lower.includes('suspect')) {
      return 'bg-red-900 border-red-500 text-red-100';
    }
    if (lower.includes('pneumonia') && !lower.includes('no')) {
      return 'bg-yellow-900 border-yellow-500 text-yellow-100';
    }
    return 'bg-green-900 border-green-500 text-green-100';
  };

  return (
    <div className={`p-6 rounded-xl border-l-8 shadow-lg ${getCardStyle(decision)} mb-8`}>
      <h2 className="text-3xl font-bold mb-4">{decision}</h2>
      
      <div className="bg-black bg-opacity-20 p-4 rounded-lg mb-4">
        <h4 className="text-sm font-semibold uppercase tracking-wider mb-2 opacity-80">Recommended Action</h4>
        <p className="text-lg leading-relaxed whitespace-pre-line">{action}</p>
      </div>
      
      <div>
        <h4 className="text-sm font-semibold uppercase tracking-wider mb-2 opacity-80">Confidence Basis</h4>
        <p className="text-sm opacity-90 leading-relaxed">{confidence}</p>
      </div>
    </div>
  );
}

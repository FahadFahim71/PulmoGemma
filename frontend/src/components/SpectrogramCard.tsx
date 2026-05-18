export default function SpectrogramCard({ 
  base64Image, 
  tbScore, 
  pneumoniaScore 
}: { 
  base64Image: string, 
  tbScore: number, 
  pneumoniaScore: number 
}) {
  const getScoreColor = (score: number) => {
    if (score > 0.6) return 'bg-red-500';
    if (score > 0.3) return 'bg-yellow-500';
    return 'bg-green-500';
  };

  const getScoreLabel = (score: number) => {
    if (score > 0.6) return 'HIGH';
    if (score > 0.3) return 'MOD';
    return 'LOW';
  };

  return (
    <div className="bg-gray-800 p-4 rounded-lg relative overflow-hidden">
      <h3 className="text-lg font-medium text-gray-300 mb-2">Acoustic Analysis</h3>
      
      {/* Mock spectrogram image */}
      <div className="w-full h-32 bg-gray-900 rounded flex items-center justify-center relative">
        <img 
          src={`data:image/png;base64,${base64Image}`} 
          alt="Spectrogram" 
          className="w-full h-full object-cover opacity-80" 
        />
        <div className="absolute inset-0 bg-gradient-to-t from-gray-900 to-transparent pointer-events-none"></div>
      </div>

      <div className="flex flex-col space-y-2 mt-4">
        <div className="flex justify-between items-center">
          <span className="text-sm text-gray-400">TB Risk:</span>
          <span className={`px-2 py-1 rounded text-xs font-bold text-white ${getScoreColor(tbScore)}`}>
            {tbScore.toFixed(2)} {getScoreLabel(tbScore)}
          </span>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-sm text-gray-400">Pneumonia Prob:</span>
          <span className={`px-2 py-1 rounded text-xs font-bold text-white ${getScoreColor(pneumoniaScore)}`}>
            {pneumoniaScore.toFixed(2)} {getScoreLabel(pneumoniaScore)}
          </span>
        </div>
      </div>
    </div>
  );
}

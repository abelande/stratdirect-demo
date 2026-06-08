interface DrawdownPeriod {
  start: string;
  end: string;
  depth: number; // negative value, e.g., -0.15 for 15% drawdown
}

interface DrawdownHeatmapProps {
  drawdowns: DrawdownPeriod[];
}

export function DrawdownHeatmap({ drawdowns }: DrawdownHeatmapProps) {
  // Prepare heatmap data
  const cells = drawdowns.map((dd, idx) => {
    const depth = Math.abs(dd.depth);
    const intensity = Math.min(depth * 5, 1); // Scale: 0-20% DD mapped to 0-1
    
    return {
      id: idx,
      start: new Date(dd.start).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      end: new Date(dd.end).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      depth: (depth * 100).toFixed(1),
      intensity,
    };
  });

  const getColorClass = (intensity: number) => {
    if (intensity > 0.8) return 'bg-red-900';
    if (intensity > 0.6) return 'bg-red-800';
    if (intensity > 0.4) return 'bg-red-700';
    if (intensity > 0.2) return 'bg-red-600';
    return 'bg-red-500';
  };

  return (
    <div className="bg-black border border-gray-700 rounded-lg p-6">
      <h3 className="text-lg font-semibold text-white mb-4">Drawdown Heatmap</h3>
      
      {cells.length === 0 ? (
        <div className="text-center py-8 text-gray-500">No drawdown periods detected</div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-12 gap-1">
            {cells.map((cell) => (
              <div
                key={cell.id}
                className={`h-12 ${getColorClass(cell.intensity)} rounded relative group cursor-pointer`}
                title={`${cell.start} - ${cell.end}: ${cell.depth}% drawdown`}
              >
                <div className="absolute hidden group-hover:block bg-gray-800 border border-gray-600 rounded p-2 text-xs text-white z-10 bottom-full left-1/2 transform -translate-x-1/2 mb-1 whitespace-nowrap shadow-lg">
                  <div>{cell.start} - {cell.end}</div>
                  <div className="text-red-400">{cell.depth}% DD</div>
                </div>
              </div>
            ))}
          </div>
          
          <div className="flex items-center gap-2 text-xs text-gray-400 mt-4">
            <span>Intensity:</span>
            <div className="flex gap-1">
              <div className="w-6 h-4 bg-red-500 rounded" title="0-5%"></div>
              <div className="w-6 h-4 bg-red-600 rounded" title="5-10%"></div>
              <div className="w-6 h-4 bg-red-700 rounded" title="10-15%"></div>
              <div className="w-6 h-4 bg-red-800 rounded" title="15-20%"></div>
              <div className="w-6 h-4 bg-red-900 rounded" title="20%+"></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

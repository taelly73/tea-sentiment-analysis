import React, { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';

interface PlotlyChartProps {
  data: any[];
  layout?: Record<string, any>;
  config?: Record<string, any>;
  style?: React.CSSProperties;
}

const plotlyLib: any = (Plotly as any)?.react ? Plotly : (Plotly as any)?.default || Plotly;

export const PlotlyChart: React.FC<PlotlyChartProps> = ({ data, layout = {}, config = {}, style }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !plotlyLib?.react) return;
    plotlyLib.react(el, data, { autosize: true, ...layout }, { responsive: true, displayModeBar: false, ...config });
    const onResize = () => {
      if (el && plotlyLib?.Plots?.resize) plotlyLib.Plots.resize(el);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
    };
  }, [data, layout, config]);

  useEffect(() => {
    return () => {
      if (containerRef.current && plotlyLib?.purge) plotlyLib.purge(containerRef.current);
    };
  }, []);

  return <div ref={containerRef} style={{ width: '100%', ...style }} />;
};

import React, { useEffect, useRef, useState } from 'react';

interface Point {
  x: number;
  y: number;
}

type Tool = 'indoor' | 'outdoor' | 'gas' | 'power' | 'condens' | 'freehand';

interface Mark {
  tool: Tool;
  points: Point[];
}

interface ToolOption {
  id: Tool;
  label: string;
  color: string;
  shape: 'rectangle' | 'line' | 'freehand';
}

const toolOptions: ToolOption[] = [
  { id: 'indoor', label: 'Binnenunit', color: '#14b8a6', shape: 'rectangle' },
  { id: 'outdoor', label: 'Buitenunit', color: '#f97316', shape: 'rectangle' },
  { id: 'gas', label: 'Gas', color: '#ef4444', shape: 'line' },
  { id: 'power', label: 'Stroom', color: '#eab308', shape: 'line' },
  { id: 'condens', label: 'Condens', color: '#3b82f6', shape: 'line' },
  { id: 'freehand', label: 'Vrij tekenen', color: '#a855f7', shape: 'freehand' },
];

interface PhotoAnnotationEditorProps {
  file: File;
  onCancel: () => void;
  onSave: (file: File) => void;
}

function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export const PhotoAnnotationEditor: React.FC<PhotoAnnotationEditorProps> = ({ file, onCancel, onSave }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const [imageUrl, setImageUrl] = useState('');
  const [tool, setTool] = useState<Tool>('indoor');
  const [marks, setMarks] = useState<Mark[]>([]);
  const [draft, setDraft] = useState<Mark | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!imageUrl || !canvasRef.current) return;
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 1500 / image.naturalWidth, 1000 / image.naturalHeight);
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) return;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      for (const mark of [...marks, ...(draft ? [draft] : [])]) {
        const option = toolOptions.find((item) => item.id === mark.tool);
        if (!option || mark.points.length < 1) continue;
        const start = mark.points[0];
        const end = mark.points[mark.points.length - 1];
        const x1 = start.x * canvas.width;
        const y1 = start.y * canvas.height;
        const x2 = end.x * canvas.width;
        const y2 = end.y * canvas.height;
        context.strokeStyle = option.color;
        context.fillStyle = option.color;
        context.lineWidth = Math.max(5, canvas.width / 240);
        context.lineCap = 'round';
        context.lineJoin = 'round';

        if (option.shape === 'rectangle') {
          const left = Math.min(x1, x2);
          const top = Math.min(y1, y2);
          const width = Math.max(1, Math.abs(x2 - x1));
          const height = Math.max(1, Math.abs(y2 - y1));
          context.globalAlpha = 0.18;
          context.fillRect(left, top, width, height);
          context.globalAlpha = 1;
          context.strokeRect(left, top, width, height);
          context.font = `700 ${Math.max(15, canvas.width / 42)}px sans-serif`;
          const labelWidth = context.measureText(option.label).width + 18;
          context.fillRect(left, Math.max(0, top - 30), labelWidth, 28);
          context.fillStyle = '#ffffff';
          context.textBaseline = 'middle';
          context.fillText(option.label, left + 9, Math.max(14, top - 16));
        } else if (option.shape === 'line' && mark.points.length >= 2) {
          context.beginPath();
          context.moveTo(x1, y1);
          context.lineTo(x2, y2);
          context.stroke();
          const angle = Math.atan2(y2 - y1, x2 - x1);
          const arrow = Math.max(12, canvas.width / 70);
          context.beginPath();
          context.moveTo(x2, y2);
          context.lineTo(x2 - arrow * Math.cos(angle - Math.PI / 6), y2 - arrow * Math.sin(angle - Math.PI / 6));
          context.lineTo(x2 - arrow * Math.cos(angle + Math.PI / 6), y2 - arrow * Math.sin(angle + Math.PI / 6));
          context.closePath();
          context.fill();
          context.font = `700 ${Math.max(14, canvas.width / 48)}px sans-serif`;
          const midX = (x1 + x2) / 2;
          const midY = (y1 + y2) / 2;
          context.fillStyle = 'rgba(7, 18, 32, 0.82)';
          const labelWidth = context.measureText(option.label).width + 16;
          context.fillRect(midX - 4, midY - 24, labelWidth, 26);
          context.fillStyle = option.color;
          context.textBaseline = 'middle';
          context.fillText(option.label, midX + 4, midY - 11);
        } else if (option.shape === 'freehand') {
          context.beginPath();
          context.moveTo(x1, y1);
          for (const point of mark.points.slice(1)) context.lineTo(point.x * canvas.width, point.y * canvas.height);
          if (mark.points.length === 1) context.lineTo(x1 + 1, y1 + 1);
          context.stroke();
        }
      }

      if (note.trim()) {
        const fontSize = Math.max(18, canvas.width / 34);
        const lineHeight = fontSize * 1.3;
        context.font = `600 ${fontSize}px sans-serif`;
        const lines = wrapText(context, note, canvas.width - 40);
        const bannerHeight = lines.length * lineHeight + 24;
        context.fillStyle = 'rgba(7, 18, 32, 0.86)';
        context.fillRect(0, canvas.height - bannerHeight, canvas.width, bannerHeight);
        context.fillStyle = '#ffffff';
        context.textBaseline = 'top';
        lines.forEach((line, index) => context.fillText(line, 20, canvas.height - bannerHeight + 12 + index * lineHeight));
      }
    };
    image.src = imageUrl;
  }, [imageUrl, marks, draft, note]);

  const getPoint = (event: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    setDraft({ tool, points: [getPoint(event)] });
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const point = getPoint(event);
    setDraft((current) => current && ({
      ...current,
      points: toolOptions.find((item) => item.id === current.tool)?.shape === 'freehand'
        ? [...current.points, point]
        : [current.points[0], point],
    }));
  };

  const finishMark = () => {
    drawingRef.current = false;
    if (draft) setMarks((current) => [...current, draft]);
    setDraft(null);
  };

  const save = () => {
    const canvas = canvasRef.current;
    if (!canvas || saving) return;
    setSaving(true);
    canvas.toBlob((blob) => {
      if (!blob) {
        setSaving(false);
        return;
      }
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'werffoto';
      onSave(new File([blob], `${baseName}-plan.jpg`, { type: 'image/jpeg' }));
    }, 'image/jpeg', 0.9);
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-5xl max-h-[94vh] overflow-y-auto rounded-xl bg-white dark:bg-[#111C30] p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0B1220] dark:text-[#F0F5F9]">Werffoto annoteren</h2>
            <p className="text-xs text-slate-500 mt-1">Sleep op de foto om een unitvak of leiding te tekenen.</p>
          </div>
          <button type="button" onClick={onCancel} className="text-xs text-slate-500">Sluiten</button>
        </div>
        <div className="flex flex-wrap gap-2">
          {toolOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setTool(option.id)}
              aria-pressed={tool === option.id}
              className={`rounded-lg border px-3 py-2 text-xs font-semibold ${tool === option.id ? 'border-slate-800 bg-slate-100 dark:border-white dark:bg-slate-800' : 'border-slate-200 dark:border-slate-700'}`}
            >
              <span className="mr-2 inline-block h-3 w-3 rounded-sm align-middle" style={{ backgroundColor: option.color }} />
              {option.label}
            </button>
          ))}
        </div>
        <div className="rounded-lg bg-slate-100 dark:bg-[#0B1220] p-2 flex justify-center">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishMark}
            onPointerCancel={finishMark}
            className="max-h-[52vh] max-w-full touch-none cursor-crosshair rounded"
            aria-label="Teken unitvakken en leidingroutes op de werffoto"
          />
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
          {toolOptions.filter((option) => option.shape !== 'freehand').map((option) => (
            <span key={option.id} className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: option.color }} />{option.label}</span>
          ))}
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Notitie op de foto</label>
          <textarea
            rows={2}
            maxLength={240}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="bv. Buitenunit hier plaatsen; leiding via deze muur"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] px-3 py-2 text-sm"
          />
        </div>
        <div className="flex justify-between gap-2">
          <button type="button" onClick={() => setMarks((current) => current.slice(0, -1))} disabled={!marks.length} className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold disabled:opacity-40">
            Laatste markering wissen
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold">Annuleren</button>
            <button type="button" onClick={save} disabled={saving} className="px-4 py-2 rounded-lg bg-[#36D9AE] text-[#0B1220] text-xs font-bold">
              {saving ? 'Opslaan...' : 'Plan bewaren'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

"use client";

import { useRef, useState, useEffect, useCallback } from "react";
import type { FC } from 'react';
import {
  Pencil, Brush, Eraser, RectangleHorizontal, Circle, Type,
  Undo2, Redo2, Save, Download, Trash2, Palette,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Slider } from "@/components/ui/slider";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";

type Tool = "pen" | "brush" | "eraser" | "rectangle" | "circle" | "text";
const colors = ["#000000", "#ef4444", "#f97316", "#eab308", "#22c55e", "#3b82f6", "#8b5cf6", "#ec4899", "#ffffff", "#9ca3af"];
type Position = { x: number; y: number };

const Canvas: FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const contextRef = useRef<CanvasRenderingContext2D | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState("#000000");
  const [brushSize, setBrushSize] = useState(5);
  const [history, setHistory] = useState<ImageData[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const snapshotRef = useRef<ImageData | null>(null);
  const startPosRef = useRef<Position | null>(null);
  const { toast } = useToast();

  const saveState = useCallback(() => {
    if (!canvasRef.current || !contextRef.current) return;
    const canvas = canvasRef.current;
    const data = contextRef.current.getImageData(0, 0, canvas.width, canvas.height);
    
    setHistory(prevHistory => {
      const newHistory = prevHistory.slice(0, historyIndex + 1);
      return [...newHistory, data];
    });
    setHistoryIndex(prevIndex => prevIndex + 1);
  }, [historyIndex]);
  

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    contextRef.current = context;

    const setCanvasDimensions = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = parent.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      context.scale(dpr, dpr);
      
      if (history.length > 0 && history[historyIndex]) {
        context.putImageData(history[historyIndex], 0, 0);
      } else {
        context.fillStyle = "#FFFFFF";
        context.fillRect(0, 0, canvas.width, canvas.height);
        if(historyIndex === -1) {
          const data = context.getImageData(0, 0, canvas.width, canvas.height);
          setHistory([data]);
          setHistoryIndex(0);
        }
      }
    };

    const loadFromLocalStorage = () => {
        const savedDrawing = localStorage.getItem("canvascraft_drawing");
        if (savedDrawing) {
            const img = new Image();
            img.onload = () => {
                setCanvasDimensions();
                context.drawImage(img, 0, 0, canvas.width / (window.devicePixelRatio || 1), canvas.height / (window.devicePixelRatio || 1));
                const data = context.getImageData(0, 0, canvas.width, canvas.height);
                setHistory([data]);
                setHistoryIndex(0);
            };
            img.src = savedDrawing;
        } else {
            setCanvasDimensions();
        }
    }
    loadFromLocalStorage();

    const resizeObserver = new ResizeObserver(setCanvasDimensions);
    resizeObserver.observe(canvas.parentElement!);
    
    return () => resizeObserver.disconnect();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const context = contextRef.current;
    if (context) {
      context.strokeStyle = tool === 'eraser' ? '#FFFFFF' : color;
      context.fillStyle = color;
      context.lineWidth = tool === 'brush' ? brushSize * 2 : brushSize;
      context.globalAlpha = tool === 'brush' ? 0.3 : 1;
      context.lineCap = "round";
      context.lineJoin = "round";
    }
  }, [color, brushSize, tool]);
  
  const getMousePos = (e: MouseEvent | TouchEvent): Position => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    const context = contextRef.current;
    if (!context) return;
    const pos = getMousePos(e.nativeEvent);
    startPosRef.current = pos;
    setIsDrawing(true);
    snapshotRef.current = context.getImageData(0, 0, context.canvas.width, context.canvas.height);

    if (tool === 'pen' || tool === 'brush' || tool === 'eraser') {
      context.beginPath();
      context.moveTo(pos.x, pos.y);
    } else if (tool === 'text') {
      const text = prompt("Enter text:");
      if (text) {
        context.font = `${brushSize * 4}px ${getComputedStyle(document.body).fontFamily.split(',')[0]}`;
        context.fillText(text, pos.x, pos.y);
        saveState();
      }
      setIsDrawing(false);
    }
  };

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    if (!isDrawing || !contextRef.current || !startPosRef.current) return;
    const context = contextRef.current;
    const pos = getMousePos(e.nativeEvent);

    if(snapshotRef.current) context.putImageData(snapshotRef.current, 0, 0);

    if (tool === 'pen' || tool === 'brush' || tool === 'eraser') {
      context.lineTo(pos.x, pos.y);
      context.stroke();
    } else if (tool === 'rectangle') {
      context.beginPath();
      context.rect(startPosRef.current.x, startPosRef.current.y, pos.x - startPosRef.current.x, pos.y - startPosRef.current.y);
      context.stroke();
    } else if (tool === 'circle') {
      context.beginPath();
      const radius = Math.sqrt(Math.pow(pos.x - startPosRef.current.x, 2) + Math.pow(pos.y - startPosRef.current.y, 2));
      context.arc(startPosRef.current.x, startPosRef.current.y, radius, 0, 2 * Math.PI);
      context.stroke();
    }
  };

  const stopDrawing = () => {
    if (!contextRef.current || !isDrawing) return;
    contextRef.current.closePath();
    saveState();
    setIsDrawing(false);
  };
  
  const handleUndo = useCallback(() => {
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      setHistoryIndex(newIndex);
      contextRef.current?.putImageData(history[newIndex], 0, 0);
    }
  }, [history, historyIndex]);

  const handleRedo = useCallback(() => {
    if (historyIndex < history.length - 1) {
      const newIndex = historyIndex + 1;
      setHistoryIndex(newIndex);
      contextRef.current?.putImageData(history[newIndex], 0, 0);
    }
  }, [history, historyIndex]);
  
  const handleSave = () => {
    if (!canvasRef.current) return;
    localStorage.setItem('canvascraft_drawing', canvasRef.current.toDataURL('image/png'));
    toast({ title: "Project Saved!", description: "Your artwork has been saved to your browser." });
  };
  
  const handleExport = () => {
    if (!canvasRef.current) return;
    const link = document.createElement('a');
    link.download = 'CanvasCraft.png';
    link.href = canvasRef.current.toDataURL('image/png');
    link.click();
  };
  
  const handleClear = () => {
    if (!canvasRef.current || !contextRef.current) return;
    const canvas = canvasRef.current;
    contextRef.current.fillStyle = '#FFFFFF';
    contextRef.current.fillRect(0, 0, canvas.width, canvas.height);
    saveState();
  };

  const toolData: { name: Tool; icon: React.ElementType; label: string }[] = [
    { name: "pen", icon: Pencil, label: "Pen" },
    { name: "brush", icon: Brush, label: "Brush" },
    { name: "eraser", icon: Eraser, label: "Eraser" },
    { name: "rectangle", icon: RectangleHorizontal, label: "Rectangle" },
    { name: "circle", icon: Circle, label: "Circle" },
    { name: "text", icon: Type, label: "Text" },
  ];

  return (
    <TooltipProvider>
      <div className="flex flex-col h-screen w-screen bg-background text-foreground overflow-hidden">
        <header className="flex items-center justify-between p-2 border-b z-10 bg-card shadow-sm flex-wrap gap-2">
          <h1 className="text-xl font-bold font-headline pl-2 hidden sm:block">CanvasCraft</h1>
          <div className="flex items-center gap-1 mx-auto sm:mx-0">
            {toolData.map(({ name, icon: Icon, label }) => (
              <Tooltip key={name} delayDuration={100}>
                <TooltipTrigger asChild>
                  <Button variant={tool === name ? "secondary" : "ghost"} size="icon" onClick={() => setTool(name)}>
                    <Icon className="h-5 w-5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent><p>{label}</p></TooltipContent>
              </Tooltip>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <Tooltip delayDuration={100}><TooltipTrigger asChild><Button variant="ghost" size="icon" onClick={handleUndo} disabled={historyIndex <= 0}><Undo2 className="h-5 w-5" /></Button></TooltipTrigger><TooltipContent><p>Undo</p></TooltipContent></Tooltip>
            <Tooltip delayDuration={100}><TooltipTrigger asChild><Button variant="ghost" size="icon" onClick={handleRedo} disabled={historyIndex >= history.length - 1}><Redo2 className="h-5 w-5" /></Button></TooltipTrigger><TooltipContent><p>Redo</p></TooltipContent></Tooltip>
            <Separator orientation="vertical" className="h-6 mx-1" />
            <Tooltip delayDuration={100}><TooltipTrigger asChild><Button variant="ghost" size="icon" onClick={handleSave}><Save className="h-5 w-5" /></Button></TooltipTrigger><TooltipContent><p>Save</p></TooltipContent></Tooltip>
            <Tooltip delayDuration={100}><TooltipTrigger asChild><Button variant="ghost" size="icon" onClick={handleExport}><Download className="h-5 w-5" /></Button></TooltipTrigger><TooltipContent><p>Export</p></TooltipContent></Tooltip>
            <Tooltip delayDuration={100}><TooltipTrigger asChild><Button variant="destructive" size="icon" onClick={handleClear}><Trash2 className="h-5 w-5" /></Button></TooltipTrigger><TooltipContent><p>Clear</p></TooltipContent></Tooltip>
          </div>
        </header>
        <div className="flex flex-grow overflow-hidden">
          <aside className="p-2 md:p-4 flex flex-col gap-4 bg-card border-r shadow-sm z-10 items-center">
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="icon"><Palette className="h-5 w-5"/></Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-2" side="right">
                <div className="grid grid-cols-5 gap-1">
                  {colors.map((c) => (
                    <button key={c} className="h-6 w-6 rounded-full border-2 transition-transform transform hover:scale-110" style={{ backgroundColor: c, borderColor: color === c ? 'hsl(var(--primary))' : 'transparent' }} onClick={() => setColor(c)} />
                  ))}
                </div>
              </PopoverContent>
            </Popover>
            <div className="w-8 h-8 rounded-full border-2 border-muted" style={{backgroundColor: color}}></div>
            <Separator/>
            <div className="flex flex-col gap-2 items-center h-48 justify-center">
                <div className="text-xs font-medium">Size</div>
                <div className="text-sm font-bold select-none">{brushSize}px</div>
                <Slider defaultValue={[brushSize]} min={1} max={50} step={1} onValueChange={(val) => setBrushSize(val[0])} orientation="vertical" className="h-32" />
            </div>
          </aside>
          <main className="flex-grow h-full w-full">
            <div className="w-full h-full p-4">
              <Card className="w-full h-full overflow-hidden shadow-lg border-2 border-primary/20">
                <canvas
                  ref={canvasRef}
                  className="w-full h-full bg-white touch-none"
                  onMouseDown={startDrawing} onMouseMove={draw} onMouseUp={stopDrawing} onMouseLeave={stopDrawing}
                  onTouchStart={startDrawing} onTouchMove={draw} onTouchEnd={stopDrawing}
                />
              </Card>
            </div>
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
};

export default Canvas;

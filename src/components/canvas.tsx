"use client";

import { useRef, useState, useEffect, useCallback } from "react";
import type { FC } from 'react';
import {
  Pencil, Brush, Eraser, RectangleHorizontal, Circle, Type,
  Undo2, Redo2, Save, Download, Trash2, Palette,
  Move, Slash, ArrowRight, Square,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Slider } from "@/components/ui/slider";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";

type Tool = 
  | "pen" | "brush" | "eraser" 
  | "rectangle" | "filled-rectangle" 
  | "circle" | "filled-circle"
  | "line" | "arrow"
  | "text" | "move";

type Position = { x: number; y: number };

type Element = {
  id: number;
  type: Tool;
  points?: Position[]; // For pen, brush, eraser
  start?: Position; // For shapes
  end?: Position; // For shapes
  text?: string;
  font?: string;
  color: string;
  brushSize: number;
  globalAlpha: number;
  offsetX: number;
  offsetY: number;
};

const colors = ["#000000", "#ef4444", "#f97316", "#eab308", "#22c55e", "#3b82f6", "#8b5cf6", "#ec4899", "#ffffff", "#9ca3af"];

const Canvas: FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const contextRef = useRef<CanvasRenderingContext2D | null>(null);
  
  const [elements, setElements] = useState<Element[]>([]);
  const [currentElement, setCurrentElement] = useState<Element | null>(null);

  const [isDrawing, setIsDrawing] = useState(false);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState("#000000");
  const [brushSize, setBrushSize] = useState(5);
  
  const [history, setHistory] = useState<Element[][]>([[]]);
  const [historyIndex, setHistoryIndex] = useState(0);

  const [selectedElement, setSelectedElement] = useState<Element | null>(null);
  const [action, setAction] = useState<"none" | "drawing" | "moving" | "resizing">("none");
  const [isClient, setIsClient] = useState(false);
  const [startPan, setStartPan] = useState({x: 0, y: 0});

  const { toast } = useToast();

  const drawShape = useCallback((context: CanvasRenderingContext2D, type: Tool, start: Position, end: Position, lineWidth: number) => {
    context.beginPath();
    switch (type) {
        case 'rectangle':
            context.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y);
            break;
        case 'filled-rectangle':
            context.fillRect(start.x, start.y, end.x - start.x, end.y - start.y);
            break;
        case 'circle': {
            const radius = Math.sqrt(Math.pow(end.x - start.x, 2) + Math.pow(end.y - start.y, 2));
            context.arc(start.x, start.y, radius, 0, 2 * Math.PI);
            context.stroke();
            break;
        }
        case 'filled-circle': {
            const radius = Math.sqrt(Math.pow(end.x - start.x, 2) + Math.pow(end.y - start.y, 2));
            context.arc(start.x, start.y, radius, 0, 2 * Math.PI);
            context.fill();
            break;
        }
        case 'line':
            context.moveTo(start.x, start.y);
            context.lineTo(end.x, end.y);
            context.stroke();
            break;
        case 'arrow':
            const headlen = 10 + lineWidth / 2;
            const angle = Math.atan2(end.y - start.y, end.x - start.x);
            context.moveTo(start.x, start.y);
            context.lineTo(end.x, end.y);
            context.lineTo(end.x - headlen * Math.cos(angle - Math.PI / 6), end.y - headlen * Math.sin(angle - Math.PI / 6));
            context.moveTo(end.x, end.y);
            context.lineTo(end.x - headlen * Math.cos(angle + Math.PI / 6), end.y - headlen * Math.sin(angle + Math.PI / 6));
            context.stroke();
            break;
    }
  }, []);

  const redrawCanvas = useCallback(() => {
    const context = contextRef.current;
    if (!context) return;
    const canvas = context.canvas;
    const elementsToDraw = currentElement ? [...elements, currentElement] : elements;

    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#FFFFFF";
    context.fillRect(0, 0, canvas.width, canvas.height);

    elementsToDraw.forEach(element => {
      context.save();
      context.translate(element.offsetX, element.offsetY);

      context.strokeStyle = element.type === 'eraser' ? '#FFFFFF' : element.color;
      context.fillStyle = element.color;
      context.lineWidth = element.brushSize;
      context.globalAlpha = element.globalAlpha;
      context.lineCap = "round";
      context.lineJoin = "round";
      
      switch (element.type) {
        case "pen":
        case "brush":
        case "eraser":
          context.beginPath();
          element.points?.forEach((p, i) => {
            if (i === 0) context.moveTo(p.x, p.y);
            else context.lineTo(p.x, p.y);
          });
          context.stroke();
          break;
        case "rectangle":
        case "filled-rectangle":
        case "line":
        case "arrow":
        case "circle":
        case "filled-circle":
          if(element.start && element.end) {
            drawShape(context, element.type, element.start, element.end, element.brushSize);
          }
          break;
        case "text":
          if (element.text && element.start && element.font) {
            context.font = element.font;
            context.fillText(element.text, element.start.x, element.start.y);
          }
          break;
      }
      context.restore();
    });
  }, [drawShape, elements, currentElement]);

  const saveState = useCallback(() => {
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(elements);
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
  }, [elements, history, historyIndex]);

  useEffect(() => {
    setIsClient(true);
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
        redrawCanvas(); 
    };

    const loadFromLocalStorage = () => {
        const savedDrawing = localStorage.getItem("canvascraft_drawing_elements");
        if (savedDrawing) {
            const parsedElements = JSON.parse(savedDrawing);
            setElements(parsedElements);
            setHistory([[], parsedElements]);
            setHistoryIndex(1);
        }
    }

    loadFromLocalStorage();
    setCanvasDimensions();

    const resizeObserver = new ResizeObserver(() => {
        setCanvasDimensions();
    });
    if (canvas.parentElement) {
      resizeObserver.observe(canvas.parentElement);
    }
    
    return () => {
      if(canvas.parentElement) resizeObserver.unobserve(canvas.parentElement);
    }
  }, [redrawCanvas]);

  useEffect(() => {
    redrawCanvas();
  }, [elements, currentElement, redrawCanvas]);
  
  const getMousePos = (e: MouseEvent | TouchEvent | React.MouseEvent | React.TouchEvent): Position => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const nativeEvent = 'nativeEvent' in e ? e.nativeEvent : e;
    const clientX = 'touches' in nativeEvent ? nativeEvent.touches[0].clientX : nativeEvent.clientX;
    const clientY = 'touches' in nativeEvent ? nativeEvent.touches[0].clientY : nativeEvent.clientY;
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const getElementAtPosition = (pos: Position): Element | null => {
    for (let i = elements.length - 1; i >= 0; i--) {
        const el = elements[i];
        const xOffset = el.offsetX || 0;
        const yOffset = el.offsetY || 0;

        if (el.points) { // pen, brush, eraser
            for(const p of el.points) {
                if(Math.abs(p.x + xOffset - pos.x) < el.brushSize/2 && Math.abs(p.y + yOffset - pos.y) < el.brushSize/2) {
                    return el;
                }
            }
        } else if (el.start && el.end) { // shapes
            const minX = Math.min(el.start.x, el.end.x) + xOffset;
            const maxX = Math.max(el.start.x, el.end.x) + xOffset;
            const minY = Math.min(el.start.y, el.end.y) + yOffset;
            const maxY = Math.max(el.start.y, el.end.y) + yOffset;
            if(pos.x >= minX && pos.x <= maxX && pos.y >= minY && pos.y <= maxY) {
                return el;
            }
        } else if (el.start && el.text) { // text
            const ctx = contextRef.current;
            if(!ctx) continue;
            ctx.font = el.font || '16px sans-serif';
            const textWidth = ctx.measureText(el.text).width;
            const textHeight = parseInt(el.font || '16', 10);
            const minX = el.start.x + xOffset;
            const maxX = minX + textWidth;
            const minY = el.start.y - textHeight + yOffset;
            const maxY = el.start.y + yOffset;
            if(pos.x >= minX && pos.x <= maxX && pos.y >= minY && pos.y <= maxY) {
                return el;
            }
        }
    }
    return null;
  };

  const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    const pos = getMousePos(e);

    if (tool === 'move') {
        const el = getElementAtPosition(pos);
        if (el) {
            setAction("moving");
            setSelectedElement(el);
            setStartPan({ x: pos.x - el.offsetX, y: pos.y - el.offsetY });
        }
    } else {
        setAction("drawing");
        const newElement: Element = {
          id: Date.now(),
          type: tool,
          color,
          brushSize: tool === 'brush' ? brushSize * 2 : brushSize,
          globalAlpha: tool === 'brush' ? 0.3 : 1,
          start: pos,
          end: pos,
          points: tool === "pen" || tool === "brush" || tool === "eraser" ? [pos] : undefined,
          offsetX: 0,
          offsetY: 0,
        };

        if (tool === 'text') {
          const text = prompt("Enter text:");
          if (text) {
            newElement.text = text;
            newElement.font = `${brushSize * 4}px ${getComputedStyle(document.body).fontFamily.split(',')[0]}`;
            setElements(prev => [...prev, newElement]);
            setAction("none");
            saveState();
          } else {
            setAction("none");
          }
          return;
        }

        setCurrentElement(newElement);
    }
  };

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    const pos = getMousePos(e);
    
    if (action === "moving" && selectedElement) {
        const newOffsetX = pos.x - startPan.x;
        const newOffsetY = pos.y - startPan.y;
        const updatedElement = { ...selectedElement, offsetX: newOffsetX, offsetY: newOffsetY };
        const newElements = elements.map(el => el.id === selectedElement.id ? updatedElement : el);
        setElements(newElements);
    } else if (action === "drawing" && currentElement) {
      if (currentElement.type === 'pen' || currentElement.type === 'brush' || currentElement.type === 'eraser') {
        setCurrentElement({ ...currentElement, points: [...(currentElement.points || []), pos] });
      } else {
        setCurrentElement({ ...currentElement, end: pos });
      }
    }
  };

  const stopDrawing = () => {
    if(action === "drawing" && currentElement) {
        setElements(prev => [...prev, currentElement]);
        saveState();
    }
    
    if(action === 'moving' && selectedElement) {
      saveState();
    }

    setAction("none");
    setCurrentElement(null);
    setSelectedElement(null);
  };
  
  const handleUndo = useCallback(() => {
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      setHistoryIndex(newIndex);
      setElements(history[newIndex]);
    }
  }, [history, historyIndex]);

  const handleRedo = useCallback(() => {
    if (historyIndex < history.length - 1) {
      const newIndex = historyIndex + 1;
      setHistoryIndex(newIndex);
      setElements(history[newIndex]);
    }
  }, [history, historyIndex]);
  
  const handleSave = () => {
    localStorage.setItem('canvascraft_drawing_elements', JSON.stringify(elements));
    toast({ title: "Project Saved!", description: "Your artwork has been saved to your browser." });
  };
  
  const handleExport = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = 'CanvasCraft.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  };
  
  const handleClear = () => {
    setElements([]);
    setHistory([[]]);
    setHistoryIndex(0);
    localStorage.removeItem('canvascraft_drawing_elements');
  };

  const toolData: { name: Tool; icon: React.ElementType; label: string, filledIcon?: boolean }[] = [
    { name: "move", icon: Move, label: "Move" },
    { name: "pen", icon: Pencil, label: "Pen" },
    { name: "brush", icon: Brush, label: "Brush" },
    { name: "eraser", icon: Eraser, label: "Eraser" },
    { name: "line", icon: Slash, label: "Line" },
    { name: "arrow", icon: ArrowRight, label: "Arrow" },
    { name: "rectangle", icon: RectangleHorizontal, label: "Rectangle" },
    { name: "filled-rectangle", icon: Square, label: "Filled Rectangle", filledIcon: true },
    { name: "circle", icon: Circle, label: "Circle" },
    { name: "filled-circle", icon: Circle, label: "Filled Circle", filledIcon: true },
    { name: "text", icon: Type, label: "Text" },
  ];

  if (!isClient) {
    return null;
  }

  return (
    <TooltipProvider>
      <div className="flex flex-col h-screen w-screen bg-background text-foreground overflow-hidden">
        <header className="flex items-center justify-between p-2 border-b z-10 bg-card shadow-sm flex-wrap gap-2">
          <h1 className="text-xl font-bold font-headline pl-2 hidden sm:block">CanvasCraft</h1>
          <div className="flex items-center gap-1 mx-auto sm:mx-0 flex-wrap justify-center">
            {toolData.map(({ name, icon: Icon, label, filledIcon }) => (
              <Tooltip key={name} delayDuration={100}>
                <TooltipTrigger asChild>
                  <Button 
                    variant={tool === name ? "secondary" : "ghost"} 
                    size="icon" 
                    onClick={() => setTool(name)}
                    className="relative"
                  >
                    <Icon className="h-5 w-5" />
                    {name === 'filled-circle' && <div className="absolute h-3 w-3 bg-current rounded-full" style={{ left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }}></div>}
                    {name === 'filled-rectangle' && <div className="absolute h-3 w-3 bg-current" style={{ left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }}></div>}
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
                  className="w-full h-full bg-white touch-none cursor-crosshair"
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

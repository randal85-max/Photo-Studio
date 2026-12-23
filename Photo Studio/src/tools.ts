import { Move, SquareDashed, Lasso, Wand2, Crop, Pipette, Brush, Eraser, PaintBucket, Stamp, Type, Shapes, Hand, ZoomIn, type LucideIcon } from 'lucide-react';

export type ToolId = 'move' | 'marquee' | 'lasso' | 'wand' | 'crop' | 'eyedropper' | 'brush' | 'eraser' | 'bucket' | 'clone' | 'text' | 'shape' | 'hand' | 'zoom';

export interface ToolDef { id: ToolId; name: string; key: string; icon: LucideIcon }

export const TOOLS: ToolDef[] = [
  { id: 'move', name: 'Move', key: 'V', icon: Move },
  { id: 'marquee', name: 'Marquee Selection', key: 'M', icon: SquareDashed },
  { id: 'lasso', name: 'Lasso', key: 'L', icon: Lasso },
  { id: 'wand', name: 'Magic Wand', key: 'W', icon: Wand2 },
  { id: 'crop', name: 'Crop', key: 'C', icon: Crop },
  { id: 'eyedropper', name: 'Eyedropper', key: 'I', icon: Pipette },
  { id: 'brush', name: 'Brush', key: 'B', icon: Brush },
  { id: 'eraser', name: 'Eraser', key: 'E', icon: Eraser },
  { id: 'bucket', name: 'Paint Bucket / Gradient', key: 'G', icon: PaintBucket },
  { id: 'clone', name: 'Clone Stamp', key: 'S', icon: Stamp },
  { id: 'text', name: 'Text', key: 'T', icon: Type },
  { id: 'shape', name: 'Shape', key: 'U', icon: Shapes },
  { id: 'hand', name: 'Hand', key: 'H', icon: Hand },
  { id: 'zoom', name: 'Zoom', key: 'Z', icon: ZoomIn },
];

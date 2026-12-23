import { useEffect } from 'react';
import MenuBar from './components/MenuBar';
import OptionsBar from './components/OptionsBar';
import ToolDock from './components/ToolDock';
import ViewportCanvas from './components/ViewportCanvas';
import StatusBar from './components/StatusBar';
import RightPanels from './components/panels/RightPanels';
import NewDocumentDialog from './components/dialogs/NewDocumentDialog';
import ExportDialog from './components/dialogs/ExportDialog';
import ColorPickerDialog from './components/dialogs/ColorPickerDialog';
import AboutDialog from './components/dialogs/AboutDialog';
import { useShortcuts } from './hooks/useShortcuts';
import { newDocument } from './engine/documentIO';
import { useEditor } from './store/editorStore';
import SizeDialog from './components/dialogs/SizeDialog';
import EffectDialog from './components/dialogs/EffectDialog';
import TextEditor from './components/TextEditor';

export default function App() {
  const dialog = useEditor((s) => s.dialog);
  const busy = useEditor((s) => s.busy);
  useShortcuts();
  useEffect(() => {
    if (!useEditor.getState().doc) newDocument('Untitled', 1920, 1080, '#ffffff');
  }, []);

  return (
    <div className="h-full flex flex-col">
      <MenuBar />
      <OptionsBar />
      <div className="flex flex-1 min-h-0">
        <ToolDock />
        <main className="relative flex-1 min-w-0"><ViewportCanvas /><TextEditor /></main>
        <RightPanels />
      </div>
      <StatusBar />
      {dialog === 'new' && <NewDocumentDialog />}
      {dialog === 'export' && <ExportDialog />}
      {dialog === 'about' && <AboutDialog />}
      {(dialog === 'fg' || dialog === 'bg') && <ColorPickerDialog which={dialog} />}
      {(dialog === 'imageSize' || dialog === 'canvasSize') && <SizeDialog mode={dialog} />}
      {dialog && typeof dialog === 'object' && <EffectDialog key={dialog.effect} effect={dialog.effect} />}
      {busy && <div role="alert" className="fixed inset-0 z-50 grid place-items-center bg-black/40 text-base">{busy}</div>}
    </div>
  );
}

/**
 * FileDropZone — drag-and-drop + Browse files affordance (UI-SPEC §Component
 * Interaction States "File drop zone"; CONTEXT.md D-03).
 *
 * Four states (UI-SPEC table verbatim):
 *   - idle:       white bg, gray-200 dashed 2px border, 120px tall.
 *                 "Drop a CSV here, or click to browse files" + Browse button.
 *   - drag-over:  jhu-heritage @ 6% alpha bg, jhu-heritage dashed 2px border.
 *                 "Drop to upload" prompt.
 *   - loaded:     white bg, gray-200 solid 1px border, FileText icon + name + size + Replace.
 *   - error:      same as loaded but with red-50 bg + AlertCircle prepended.
 *
 * Browse flow (B-3 — handler in 02-03): clicking Browse (or Enter/Space on
 * the zone) calls `window.api.shell.showOpenDialog({ properties:["openFile"],
 * filters:[{ name:"CSV", extensions:["csv"] }] })`. On non-canceled return,
 * the absolute filePath is surfaced via `onFileSelected({ name, size:-1,
 * path, raw:null })` (size is "—" in the badge because Electron renderer
 * cannot stat). For drag-drop, the File object yields `.size` directly + a
 * non-null `raw` so the renderer can preflight via `preflightCsv()`.
 *
 * Drag-drop carries an Electron extension on the `File` object exposing
 * `.path` (absolute path on disk) — surfaced when present.
 *
 * Accessibility: role="button" tabIndex=0, aria-label per UI-SPEC §ARIA
 * labels. Enter/Space invokes the Browse handler.
 */
import { useState, useRef } from "react";
import type {
  DragEvent,
  KeyboardEvent,
  ReactElement,
} from "react";
import { AlertCircle, FileText } from "lucide-react";
import { Button } from "@/components/ui/Button";

export interface SelectedFile {
  name: string;
  /** File size in bytes. -1 when unknown (Browse path; renderer cannot stat). */
  size: number;
  /** Absolute path on disk. */
  path: string;
  /** Raw File object — present for drag-drop, null for Browse-selected. */
  raw: File | null;
}

interface FileDropZoneProps {
  file: { name: string; size: number; path: string } | null;
  onFileSelected: (file: SelectedFile) => void;
  hasError: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function FileDropZone({
  file,
  onFileSelected,
  hasError,
}: FileDropZoneProps): JSX.Element {
  const [dragOver, setDragOver] = useState(false);
  // Reset key — bumped on each Browse open to discourage native focus retention.
  const zoneRef = useRef<HTMLDivElement>(null);

  async function openBrowseDialog(): Promise<void> {
    const res = await window.api.shell.showOpenDialog({
      properties: ["openFile"],
      filters: [{ name: "CSV", extensions: ["csv"] }],
      title: "Choose a CSV file",
      buttonLabel: "Choose",
    });
    if (res.canceled || res.filePaths.length === 0) return;
    const absPath = res.filePaths[0] as string;
    const baseName = absPath.split(/[/\\]/).pop() ?? absPath;
    onFileSelected({
      name: baseName,
      size: -1, // renderer cannot stat — main re-validates anyway (T-04-01)
      path: absPath,
      raw: null,
    });
  }

  function onDragEnter(e: DragEvent<HTMLDivElement>): void {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(true);
  }
  function onDragOver(e: DragEvent<HTMLDivElement>): void {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(true);
  }
  function onDragLeave(e: DragEvent<HTMLDivElement>): void {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
  }
  function onDrop(e: DragEvent<HTMLDivElement>): void {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);

    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) return;
    const raw = files[0] as File;
    // Electron's renderer File extends DOM File with an absolute `.path`.
    const filePath = (raw as File & { path?: string }).path ?? "";
    onFileSelected({
      name: raw.name,
      size: raw.size,
      path: filePath,
      raw,
    });
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>): void {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      void openBrowseDialog();
    }
  }

  // -- Render one of the four states.
  let body: ReactElement;
  if (file && hasError) {
    body = (
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <AlertCircle aria-hidden="true" className="h-4 w-4 text-red-500" />
          <FileText aria-hidden="true" className="h-4 w-4 text-gray-500" />
          <span className="font-mono text-sm font-normal text-gray-900">{file.name}</span>
          <span className="font-sans text-xs font-normal text-gray-600">
            · {formatBytes(file.size)}
          </span>
        </div>
        <Button variant="ghost" size="sm" onClick={() => void openBrowseDialog()}>
          Replace
        </Button>
      </div>
    );
  } else if (file) {
    body = (
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <FileText aria-hidden="true" className="h-4 w-4 text-gray-500" />
          <span className="font-mono text-sm font-normal text-gray-900">{file.name}</span>
          <span className="font-sans text-xs font-normal text-gray-600">
            · {formatBytes(file.size)}
          </span>
        </div>
        <Button variant="ghost" size="sm" onClick={() => void openBrowseDialog()}>
          Replace
        </Button>
      </div>
    );
  } else if (dragOver) {
    body = (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <p className="font-sans text-sm font-normal text-jhu-heritage">
          Drop to upload
        </p>
      </div>
    );
  } else {
    body = (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <p className="font-sans text-sm font-normal text-gray-500">
          Drop a CSV here, or click to browse files
        </p>
        <Button
          variant="secondary"
          size="sm"
          onClick={(e) => {
            // Stop the click from bubbling to the zone (zone listens for keyboard activation).
            e.stopPropagation();
            void openBrowseDialog();
          }}
        >
          Browse files
        </Button>
      </div>
    );
  }

  // -- Container styling per state.
  let containerCls = "rounded-md p-4";
  if (file && hasError) {
    containerCls += " border border-red-300 bg-red-50";
  } else if (file) {
    containerCls += " border border-gray-200 bg-white";
  } else if (dragOver) {
    containerCls +=
      " min-h-[120px] border-2 border-dashed border-jhu-heritage bg-[color-mix(in_srgb,#002D72_6%,white)]";
  } else {
    containerCls += " min-h-[120px] border-2 border-dashed border-gray-200 bg-white";
  }

  return (
    <div
      ref={zoneRef}
      role="button"
      tabIndex={0}
      aria-label="Upload CSV file. Press Enter or drag a file here."
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onKeyDown={onKeyDown}
      className={
        containerCls +
        " focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
      }
    >
      {body}
    </div>
  );
}

export default FileDropZone;
